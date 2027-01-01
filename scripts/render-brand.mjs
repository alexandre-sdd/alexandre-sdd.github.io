// Run from the repository root with Playwright and Chrome installed.
import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';

async function asset(path, mime) {
  const data = await readFile('assets/' + path);
  return 'data:' + mime + ';base64,' + data.toString('base64');
}

const browser = await chromium.launch({channel: 'chrome'});
try {
  const page = await browser.newPage({viewport: {width: 1200, height: 630}});
  await page.setContent(`<style>
    @font-face {font-family: Instrument; font-weight:400 700; src:url(${await asset('fonts/instrument-sans/latin.woff2','font/woff2')})}
    body {display:flow-root; margin:0; text-align:center; color:#1a3b46; font:500 38px Instrument;
      background: url(${await asset('skyline/desktop.svg','image/svg+xml')}) bottom/100% auto no-repeat,
        url(${await asset('skyline/clouds-desktop.svg','image/svg+xml')}) center 32px/100% auto no-repeat,
        linear-gradient(#bfe6f2,#e8f7f6 51%,#fff3d4 80%,#ffe1af);
      height:630px}
    img {margin:58px auto 18px; display:block; width:150px; border-radius:50%;
      background:white; border:6px solid white}
    h1 {margin:0 0 12px; font:700 72px/1.1 Instrument; letter-spacing:-.055em}
    p {margin:0; letter-spacing:-.025em}
  </style><img src="${await asset('ai-lexandre-avatar.webp','image/webp')}">
  <h1>Alexandre Sepulveda de Dietrich</h1><p>Data Science &amp; AI for Business Decisions</p>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({path:'assets/og/alexandre-portfolio.jpg',quality:92});

  const icon = await asset('favicon.svg','image/svg+xml');
  // iOS applies its own corner mask, so give it the full square artwork.
  const square = (await readFile('assets/favicon.svg', 'utf8')).replace(' clip-path="url(#r)"', '');
  const touchIcon = 'data:image/svg+xml;base64,' + Buffer.from(square).toString('base64');
  const frames = [];
  for (const size of [16,32,48,180]) {
    const tab = await browser.newPage({viewport: {width:size,height:size}});
    await tab.setContent(`<!doctype html><body style="margin:0;background:transparent"><img width="${size}" height="${size}" src="${size === 180 ? touchIcon : icon}">`);
    await tab.evaluate(() => document.images[0].decode());
    const png = await tab.screenshot({omitBackground:true});
    await tab.close();
    if (size === 180) await writeFile('assets/apple-touch-icon.png',png);
    else frames.push({size,png});
  }
  // ICO directory followed by one PNG per resolution.
  const header = Buffer.alloc(6 + 16 * frames.length);
  header.writeUInt16LE(1,2);
  header.writeUInt16LE(frames.length,4);
  let offset = header.length;
  frames.forEach(({size,png},i) => {
    const entry = 6 + 16 * i;
    header[entry] = header[entry+1] = size;
    header.writeUInt16LE(1,entry+4);
    header.writeUInt16LE(32,entry+6);
    header.writeUInt32LE(png.length,entry+8);
    header.writeUInt32LE(offset,entry+12);
    offset += png.length;
  });
  await writeFile('favicon.ico',Buffer.concat([header,...frames.map(f => f.png)]));
} finally {
  await browser.close();
}

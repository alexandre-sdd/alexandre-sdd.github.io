// Exercise the committed browser configuration without contacting Railway.
// Every browser request is intercepted. Only the loopback preview receives traffic.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const origin='http://127.0.0.1:'+Number(process.env.RECRUITER_PORT||18765);
const site='https://portfolio.invalid';
const config=execFileSync('git',['show','HEAD:interview/config.js'],{encoding:'utf8'});
const railway=config.match(/apiBaseUrl: "(https:\/\/[^"]+)"/)[1];
assert.equal((await (await fetch(origin+'/v1/health')).json()).mode,'mock');
for(const path of ['/docs/agent/events.jsonl','/.env','/apps/interview-api/.env.example',
  '/scripts/agent-check.mjs','/package.json','/assets/resume/resume_feb.pdf',
  '/assets/resume/resume_april_legacy.pdf','/journey/info','/calendar/tests']){
  assert.equal((await fetch(origin+path)).status,404,path);
}
const browser=await chromium.launch({channel:'chrome'});
try{
  for(const width of [1280,390,320]){
    const page=await browser.newPage({viewport:{width,height:820},reducedMotion:'reduce',serviceWorkers:'block'});
    page.setDefaultTimeout(6000);
    const errors=[],posts=[],histories=[];
    let dropFrame=true;
    page.on('pageerror',err=>errors.push(err.name));
    await page.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url()),path=url.pathname;
      const isChat=url.origin===railway && /^\/v1\/(health|config|interview\/stream)$/.test(path);
      if(!isChat && (url.origin!==site||req.method()!=='GET'||/^\/(calendar|journey|v1)\//.test(path))){
        errors.push(path);
        return route.abort();
      }
      const headers={'access-control-allow-origin':site,'access-control-allow-headers':'content-type','access-control-allow-methods':'GET,POST,OPTIONS'};
      if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
      if(req.method()==='POST'){
        posts.push(path);
        histories.push(req.postDataJSON().history);
      }
      if(path==='/interview/config.js')return route.fulfill({contentType:'application/javascript',body:config});
      if(dropFrame && path.startsWith('/assets/condorchito/') && path.endsWith('.png')){
        dropFrame=false;
        return route.abort();
      }
      const res=await page.request.fetch(origin+path,{method:req.method(),data:req.postDataBuffer()||undefined,
        headers:{'content-type':req.headers()['content-type']||'application/json'},maxRedirects:0});
      if(!res.ok())errors.push(path);
      return route.fulfill({status:res.status(),body:await res.body(),headers:{...headers,'content-type':res.headers()['content-type']}});
    });
    await page.goto(site+'/?dev&api=http://localhost:9000');
    await page.waitForFunction(()=>document.querySelector('#dev-status').textContent.includes('mode: mock'));
    assert.ok(await page.isHidden('#dev-panel'));
    await page.fill('#question-input','Did you use AI agents at Tiffany?');
    await page.click('#submit-button');
    await page.waitForFunction(()=>document.querySelector('#submit-status').textContent.startsWith('Answer ready'));
    const offer=page.getByRole('button',{name:'Watch Condorchito use a booking form'});
    await page.fill('#question-input','Keep this draft');
    await offer.click();
    assert.equal(await page.inputValue('#question-input'),'Keep this draft');
    await page.waitForSelector('#bob-play:text-is("Retry")');
    await page.click('#bob-play');
    await page.locator('#bob-shot').evaluate(img=>img.decode());
    await page.click('.playing-here .bob-full');
    await page.click('#bob-close');
    await page.waitForSelector('.conversation #bob-shot');
    await page.click('.playing-here .bob-try');
    await page.locator('.bob-turn .answer').last().waitFor();
    assert.match(await page.locator('.bob-turn .answer').last().innerText(),/weekday/);
    await page.fill('#question-input','Tuesday from 10:00 to 10:30');
    await page.click('#submit-button');
    await page.waitForSelector('.bob-time');
    assert.match(await page.textContent('.bob-time'),/Tuesday.*10:00–10:30/);
    await page.fill('#question-input','What about Thursday instead?');
    await page.click('#submit-button');
    assert.match(await page.locator('.bob-time').last().textContent(),/Thursday.*10:00–10:30/);
    const draft=new URL(await page.locator('.bob-actions a:text-is("Draft an email")').last().getAttribute('href'));
    assert.equal(draft.protocol,'mailto:');
    assert.match(draft.searchParams.get('body'),/Thursday.*10:00–10:30/);
    if(process.env.BOB_SCREEN)await page.screenshot({path:process.env.BOB_SCREEN+'/proposal-'+width+'.png'});
    await page.fill('#question-input','What did you work on at CHANEL?');
    await page.click('#submit-button');
    await page.waitForFunction(()=>document.querySelector('#submit-status').textContent.startsWith('Answer ready'));
    assert.equal(histories[1].length,2);
    assert.match(histories[1][0].content,/Tiffany/);
    assert.ok(!JSON.stringify(histories[1]).includes('Thursday'));
    await page.locator('.bob-actions a:text-is("Edit in calendar")').last().click();
    await page.waitForSelector('#sandbox:not([hidden])');
    assert.equal(await page.inputValue('#to'),'10:30');
    await page.click('#submit');
    await page.waitForSelector('#times strong');
    assert.match(await page.innerText('#decision'),/10:00–10:30/);
    await page.goto(site+'/booking/calendar.html');
    await page.waitForSelector('#shot[src]');
    const count=await page.evaluate(async()=>{
      const rows=(await Promise.all(['paired','holdout'].map(async name=>
        (await fetch('/booking/results/calendar/'+name+'.json')).json()))).flat();
      let count=0;
      for(const row of rows){
        for(const frame of [...row.steps.map(t=>t.frame),'end']){
          const img=new Image();
          img.src='/booking/results/calendar/'+row.id+'/'+frame+'.png';
          await img.decode();
          count++;
        }
      }
      return count;
    });
    assert.deepEqual(posts,['/v1/interview/stream','/v1/interview/stream']);
    assert.deepEqual(errors,[]);
    console.log('PASS',width,'public routing, mock chat, replay recovery, simulator and calendar frames',count);
    await page.close();
  }
}finally{await browser.close()}

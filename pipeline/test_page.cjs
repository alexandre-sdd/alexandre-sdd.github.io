// node test_page.cjs  (set PLAYWRIGHT_PATH and CHROMIUM if they are not in the default places)
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const D=require('../data/results.json'),url=pathToFileURL(path.resolve(__dirname,'../index.html')).href;
const hits=(r,k)=>D.fixed[r][D.capacity.indexOf(k)].filter(w=>w>=0).length;
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM});
 try{await Promise.all([1440,768,390,320].map(async width=>{
  const p=await b.newPage({viewport:{width,height:900},offline:true}),errors=[];
  p.on('pageerror',e=>errors.push(String(e)));p.on('request',r=>/^http/.test(r.url())&&errors.push(r.url()));
  await p.goto(url);
  const nums=()=>p.locator('#split b').allTextContents().then(a=>a.map(Number));
  const fits=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'page overflow');
  const clipped=()=>p.evaluate(()=>[...document.querySelectorAll('svg text')].filter(t=>{const r=t.getBoundingClientRect();return r.right>innerWidth||r.left<0}).map(t=>t.textContent));
  for(const r of ['cvss','epss','both'])for(const k of D.capacity){
   await p.locator(`[name=rule][value=${r}]`).check();await p.locator('#cap').fill(String(D.capacity.indexOf(k)));
   assert.deepEqual(await nums(),[D.n-D.reachable,D.reachable-hits(r,k),hits(r,k)]);
   assert.match(await p.locator('#alarm').getAttribute('aria-label'),new RegExp('^'+(D.n-hits(r,k))+' alarms'));
   await fits();assert.deepEqual(await clipped(),[]);
  }
  await p.locator('#cap').focus();const before=await nums();await p.keyboard.press('Home');assert.notDeepEqual(await nums(),before);
  for(let i=0;i<D.n;i++){await p.locator('#next').click();assert.doesNotMatch(await p.innerText('#record'),/undefined|NaN|null/)}
  await fits();
  await p.fill('#q','CVE-2026-20045');assert.match(await p.innerText('#record'),/Cisco[\s\S]*CVE-2026-20045[\s\S]*before its first Monday/);
  // Clicking a line selects it, the first and last included, and the counts never overlap.
  const box=await p.locator('#plot').boundingBox();
  for(const [y,say] of [[32,/before its first Monday/],[box.height-37,/Listed/]]){await p.locator('#plot').click({position:{x:box.width*.3,y}});assert.match(await p.innerText('#record'),say)}
  const boxes=await p.locator('#split>div').evaluateAll(a=>a.map(e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]}));
  for(let i=0;i<3;i++)for(let j=0;j<i;j++){const a=boxes[i],b=boxes[j];assert.ok(a[2]<=b[0]||b[2]<=a[0]||a[3]<=b[1]||b[3]<=a[1],'counts overlap')}
  await p.fill('#q','zzzz');assert.match(await p.innerText('#record'),/No exploited CVE/);
  await p.locator('#next').click();assert.match(await p.innerText('#record'),/CVE-2026/);
  await p.getByText('How the replay works').click();await fits();
  // Agent: every recorded case opens, shows its draft and its evidence, and every step can be read.
  const A=require('../data/agent.json'),G=require('../data/gate.json'),KIND={ticket:'Open a ticket',not_affected:'Not affected',needs_person:'Ask a person'};
  const clean=async()=>assert.doesNotMatch(await p.locator('#agent').textContent(),/undefined|NaN|\[object/);
  const choose=async i=>width>1240?p.locator(`#cases [data-i="${i}"]`).click():p.locator('#caseSel').selectOption(String(i));
  for(let i=0;i<A.cases.length;i++){const c=A.cases[i];await choose(i);
   const t=await p.innerText('#draft');assert.ok(t.includes(KIND[c.draft.decision])&&t.includes(c.cve));if(c.draft.owner_team)assert.ok(t.includes(c.draft.owner_team));
   assert.equal(await p.locator('#map button').count(),19);assert.equal(await p.locator('#map .bad,#map .ask').count(),c.draft.assets.length);
   assert.equal(await p.locator('#log li').count(),c.steps.length);assert.equal(await p.locator('.chips button').count(),c.draft.evidence.length);
   assert.match(await p.innerText('#versus'),c.baseline.ok?/This case does not need an agent/:/which is wrong\s+The/);
   for(let s=1;s<=c.steps.length;s++){await p.locator('#seek').fill(String(s));await clean();assert.equal(await p.innerText('#draft h3'),s<c.steps.length?'No draft yet':KIND[c.draft.decision])}
   await p.locator('.chips button').last().click();assert.ok((await p.innerText('.draft .rec')).startsWith(c.draft.evidence.at(-1)));await fits()}
  await choose(1);await p.locator('.draft .id').first().click();assert.match(await p.innerText('.draft .rec'),/^INV-110/);
  await p.locator('#map button').first().click();assert.match(await p.innerText('.draft .rec'),/^INV-101/);
  // Replay runs to the end by itself, pauses, and starts from the hero.
  await p.clock.install();await p.locator('#watch').click();assert.match(await p.innerText('#now'),/Step 1 of 15/);assert.equal(await p.innerText('#play'),'Pause');
  await p.clock.runFor(3000);await p.locator('#play').click();const held=await p.innerText('#now');await p.clock.runFor(5000);assert.equal(await p.innerText('#now'),held);assert.equal(await p.innerText('#play'),'Continue');
  await p.locator('#play').click();await p.clock.runFor(20000);assert.match(await p.innerText('#now'),/Step 15 of 15/);assert.equal(await p.innerText('#draft h3'),'Open a ticket');
  // Review: approve, undo, send back, then move on to the next alarm.
  await p.locator('[data-do=ok]').click();assert.match(await p.innerText('#draft'),/Approved\. This demo sends nothing/);
  await p.locator('[data-do=""]').click();await p.locator('[data-do=no]').click();assert.match(await p.locator('#caseSel').textContent(),/sent back/);
  await p.locator('[data-do=next]').click();assert.match(await p.innerText('#draft'),/GitLab/);await p.clock.runFor(25000);assert.equal(await p.innerText('#draft h3'),'Open a ticket');
  await p.fill('#q','CVE-2026-60004');await p.locator('#record [data-case]').click();assert.match(await p.innerText('#draft'),/Gitea/);await p.clock.runFor(25000);
  await p.locator('#grid button').nth(9).click();assert.match(await p.innerText('#draft'),/F5/);await p.clock.runFor(25000);
  assert.equal(await p.locator('#grid .mark:not(.no)').count(),36+9);
  for(let i=0;i<G.tries.length;i++){await p.locator(`#tries [data-i="${i}"]`).click();assert.match(await p.innerText('#answer'),G.tries[i].errors.length?/Draft refused\s+\S/:/Draft accepted/);assert.doesNotMatch(await p.innerText('.gate'),/undefined|null/)}
  await fits();
  assert.deepEqual(errors,[]);await p.close();console.log(width,'px OK');
 }))}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

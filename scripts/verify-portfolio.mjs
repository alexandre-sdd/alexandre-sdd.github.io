// Start the static server on :8000 and the mock API on :8787 first.
// PLAYWRIGHT_CHANNEL=chromium uses a Playwright-installed browser instead of Chrome.
import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import http from 'node:http';
import {setTimeout as delay} from 'node:timers/promises';

const site=process.env.PORTFOLIO_URL || 'http://127.0.0.1:8000';
const api=process.env.PORTFOLIO_API || 'http://127.0.0.1:8787';
for(const url of [site,api])assert.ok(['127.0.0.1','localhost'].includes(new URL(url).hostname),'QA needs loopback servers');
const health=await fetch(api+'/v1/health',{redirect:'error'}).then(response=>response.json());
assert.equal(health.mode,'mock','Browser checks require the local mock API');
const report=process.env.QA_OUTPUT ? pathToFileURL(process.env.QA_OUTPUT+'/') : new URL('../docs/redesign/',import.meta.url);
const output=new URL('screenshots/',report);
await fs.mkdir(output,{recursive:true});
const axe=await fs.readFile(new URL('../node_modules/axe-core/axe.min.js',import.meta.url),'utf8');
const {links}=JSON.parse(await fs.readFile(new URL('../content.json',import.meta.url),'utf8'));
const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL || 'chrome',headless:true});
const newContext=browser.newContext.bind(browser);
browser.newContext=async options=>{
  const context=await newContext({...options,serviceWorkers:'block'});
  await context.route(/^https?:\/\/(?!127\.0\.0\.1:|localhost:)/,route=>route.abort('blockedbyclient'));
  return context;
};
const newPage=browser.newPage.bind(browser);
browser.newPage=async(...args)=>{const page=await newPage(...args);page.setDefaultTimeout(12000);page.setDefaultNavigationTimeout(12000);return page;};
const results=[];
const screenshot=(page,name)=>page.screenshot({path:new URL(`${name}.png`,output).pathname});
async function check(name,run) {
  try {const details=await run();results.push({name,pass:true,...details});console.log(`PASS ${name}`);}
  catch(error) {results.push({name,pass:false,error:error.message});console.error(`FAIL ${name}: ${error.message}`);}
}
async function accessibility(page) {
  // Judge the settled text, not a word halfway through its short fade.
  await page.waitForFunction(()=>[...document.querySelectorAll('.answer')].every(el=>!el.getAnimations({subtree:true}).length));
  await page.evaluate(axe);
  const result=await page.evaluate(()=>axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));
  assert.deepEqual(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),[]);
  return result.passes.length;
}
async function overflow(page) {assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);}
async function ready(page) {await page.waitForFunction(()=>document.getElementById('submit-status').textContent!=='Connecting to the interview…');}

try {
 for(const width of [1280,390,320]) {
  await check(`opening, Work, cases and axe at ${width}px`,async()=>{
    const context=await browser.newContext({viewport:{width,height:width===1280?720:844}});
    const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(`${site}/?api=${api}`);await ready(page);await page.evaluate(()=>document.fonts.ready);
    for(const selector of ['#question-input','#submit-button','.identity-contact summary','.identity-nav a:last-child','.bob-open']) {
      const box=await page.locator(selector).boundingBox();assert.ok(box && box.y>=0 && box.y+box.height<=page.viewportSize().height,`${selector} outside first viewport`);
    }
    await overflow(page);let axeChecks=await accessibility(page);await screenshot(page,`after-home-${width}`);
    await page.locator('.identity-contact summary').click();
    const work=page.getByRole('link',{name:'Work',exact:true});
    assert.equal(await work.getAttribute('href'),'/work/');
    const rect=await work.boundingBox();
    assert.ok(rect && rect.y>=0 && rect.y+rect.height<=page.viewportSize().height);
    const contact=page.getByRole('navigation',{name:'Contact Alexandre'});
    for(const [name,href] of [['Email Alexandre',`mailto:${links.email}`],['LinkedIn',links.linkedin],['GitHub',links.github]]) {
      const link=contact.getByRole('link',{name,exact:true});
      assert.ok(await link.isVisible());
      assert.equal(await link.getAttribute('href'),href);
    }
    await overflow(page);axeChecks+=await accessibility(page);
    await page.keyboard.press('Escape');
    assert.equal(await contact.isVisible(),false);
    await page.locator('#starter-prompts summary').click();
    await page.getByRole('button',{name:'Why did CHANEL need two anomaly detectors?',exact:true}).click();
    assert.equal(await page.locator('#question-input').inputValue(),'Why did CHANEL need two anomaly detectors?');
    assert.equal(await page.locator('.exchange').count(),0,'suggestion submitted before editing');
    for(const [name,path] of [['work','/work/'],['chanel','/case-study-chanel.html'],['forvia','/case-study-forvia.html'],['youtube','/case-study-youtube.html'],['crm','/career-crm.html'],['system','/ai-lexandre-system.html'],['tomorrow','/tomorrow-you-maintenance.html']]) {
      await page.goto(site+path);await page.evaluate(()=>document.fonts.ready);await overflow(page);
      assert.ok(await page.evaluate(()=>getComputedStyle(document.body).fontFamily.includes('Instrument Sans') && document.fonts.check('16px "Instrument Sans"')));
      if(name==='forvia') {
        await page.locator('#case-artifacts-top a').first().waitFor();
        assert.doesNotMatch(await page.locator('main').innerText(),/Add link/);
      }
      axeChecks+=await accessibility(page);await screenshot(page,`after-${name}-${width}`);
      if(name==='system') {
        await page.locator('.archive > summary').click();
        await page.locator('.archive .project-details summary').click();
        await overflow(page);
      }
    }
    assert.deepEqual(errors,[]);await context.close();return {axeChecks};
  });
 }

 for(const width of [1440,1024,820,768,390,320]) await check(`project previews and booking replay controls at ${width}px`,async()=>{
   const page=await browser.newPage({viewport:{width,height:width<600?844:900}});
   try {
     await page.goto(site+'/work/#projects');
     const previews=page.locator('.project-preview img');
     assert.equal(await previews.count(),4);
     for(const image of await previews.all()) {
       await image.scrollIntoViewIfNeeded();
       await image.evaluate(img=>img.decode());
     }
     const project=page.locator('#dna-plasmid-closure');
     await project.locator('summary').click();
     const trajectory=project.locator('img');
     await trajectory.scrollIntoViewIfNeeded();
     await trajectory.evaluate(img=>img.decode());
     assert.ok(await trajectory.isVisible());
     await overflow(page);
     for(const lab of ['journey','calendar']) {
       await page.goto(site+'/booking/'+lab+'.html');
       await page.waitForFunction(()=>document.querySelector('#shot')?.naturalWidth>0);
       await overflow(page);
       await screenshot(page,`after-${lab}-${width}`);
       const label=page.locator(lab==='journey'?'#position':'#action');
       const initial=await label.innerText();
       await page.locator('#next').click();
       assert.notEqual(await label.innerText(),initial);
       await page.locator(lab==='journey'?'#back':'#prev').click();
       assert.equal(await label.innerText(),initial);
     }
   } finally {await page.close();}
 });

 for(const width of [1280,390]) await check(`real local mock: editable suggestion, roles, streaming, follow-up, citation and return at ${width}px`,async()=>{
  const page=await browser.newPage({viewport:{width,height:width===1280?720:844}});
  const requests=[],endpoints=[];page.on('request',req=>{if(req.url().includes('/v1/interview/')){requests.push(JSON.parse(req.postData()));endpoints.push(new URL(req.url()).pathname);}});
  await page.goto(`${site}/?api=${api}`);await ready(page);
  await page.locator('.role-settings summary').click();await page.locator('#role-picker').selectOption('ml-engineer');await page.locator('.role-settings summary').click();
  await page.locator('#starter-prompts summary').click();
    await page.getByRole('button',{name:'Why did CHANEL need two anomaly detectors?',exact:true}).click();
  await page.locator('#question-input').fill('Why did CHANEL need two anomaly detectors? Explain the tradeoff.');
  await page.locator('#submit-button').click();await page.waitForFunction(()=>document.getElementById('submit-status').textContent.startsWith('Answer ready'));
  assert.equal(requests[0].roleId,'ml-engineer');assert.ok(requests[0].question.includes('Explain the tradeoff'));
  assert.equal(await page.locator('.exchange').count(),1);assert.ok((await page.locator('.answer').innerText()).length>150);
  const evidence=page.locator('.message-details').first();
  assert.equal(await evidence.getAttribute('open'),null);
  const primary=evidence.getByRole('link',{name:'Chanel Europe Analytics Pipeline',includeHidden:true});
  assert.equal(await primary.isVisible(),false);
  assert.equal(await page.getByRole('textbox',{name:'Your reply'}).count(),1);
  await screenshot(page,`after-answer-mock-${width}`);
  await evidence.locator('summary').focus();await page.keyboard.press('Enter');
  assert.equal(await primary.getAttribute('href'),'/case-study-chanel.html');
  const report=page.getByRole('region',{name:'Combination Outlier Detection'});
  assert.equal(await report.getByRole('link',{name:'Open PDF'}).getAttribute('href'),'/assets/projects/Combination_Outlier_Detection.pdf');
  assert.ok(await primary.isVisible());
  const citation=evidence.locator('a[href="/case-study-chanel.html"]').first();await citation.scrollIntoViewIfNeeded();
  const readingY=await page.evaluate(()=>scrollY);
  await citation.click();await page.waitForURL('**/case-study-chanel.html');
  await page.locator('[data-interview-return]').click();await page.waitForURL(url=>url.pathname==='/' && url.searchParams.get('api')===api);await ready(page);await page.evaluate(()=>document.fonts.ready);await delay(100);
  assert.equal(await page.locator('.exchange').count(),1);assert.ok(await page.locator('.message-details').first().getAttribute('open')!==null);
  assert.ok(Math.abs((await page.evaluate(()=>scrollY))-readingY)<8,'reading position not restored');
  assert.equal(await page.locator('#role-picker').inputValue(),'ml-engineer');
  await evidence.locator('summary').click();
  await page.getByRole('button',{name:'Suggested replies'}).click();
  const suggestion=page.locator('#suggested-replies button').first();
  const suggestedText=await suggestion.innerText();
  await suggestion.click();
  assert.equal(await page.locator('#question-input').inputValue(),suggestedText);
  assert.equal(await page.locator('.exchange').count(),1);
  const originalTurn=await page.locator('.exchange').first().elementHandle();
  await page.locator('#question-input').fill('Why?');await page.locator('#question-input').press('Enter');
  await page.waitForFunction(()=>document.getElementById('submit-status').textContent.startsWith('Answer ready'));
  const followUp=requests.at(-1);assert.equal(followUp.history.length,2);assert.ok(followUp.journal.references.length);
  assert.deepEqual(endpoints,['/v1/interview/stream','/v1/interview/stream'],'genuine SSE should not silently use fallback');
  assert.equal(await page.locator('.exchange').count(),2);
  assert.ok(await originalTurn.evaluate(el=>el.isConnected),'sending a reply replaced the earlier turn');
  await screenshot(page,`after-chat-${width}`);
  await page.locator('#clear-thread').click();assert.equal(await page.locator('.exchange').count(),0);
  await page.locator('#undo-clear').click();assert.equal(await page.locator('.exchange').count(),2);
  await page.close();return {mode:'local deterministic mock',requests:requests.length};
 });

 for (const width of [1280,390,320]) await check(`recruiter project and résumé replies at ${width}px`, async () => {
   const page = await browser.newPage({viewport:{width,height:width === 1280 ? 720 : 844}});
   const requests = [];
   page.on('request', req => { if (req.url().includes('/v1/interview/')) requests.push(req); });
   await page.goto(`${site}/?api=${api}`); await ready(page);
   await page.locator('#question-input').fill('A draft for later');
   await page.getByRole('button',{name:'Show projects',exact:true}).click();
   const projects = page.getByRole('region',{name:'Selected projects'});
   assert.equal(await projects.locator('li').count(),3);
   assert.equal(await page.locator('#question-input').inputValue(),'A draft for later');
   const work = projects.getByRole('link',{name:'Browse all work'});
   assert.equal(await work.getAttribute('href'),'/work/#projects');
   await projects.scrollIntoViewIfNeeded(); await overflow(page); await accessibility(page);
   await screenshot(page,`recruiter-projects-${width}`);
   await projects.getByRole('link',{name:'Case study',exact:true}).click();
   await page.goBack(); await ready(page);
   assert.equal(await projects.locator('li').count(),3);
   await page.locator('#question-input').fill('Can I see his résumé?');
   await page.locator('#submit-button').click();
   const resume = page.getByRole('region',{name:'Résumé',exact:true});
   assert.equal(await resume.getByRole('link',{name:'Download'}).getAttribute('download'),'','PDF download attribute');
   await resume.locator('summary').click();
   await resume.locator('details img').waitFor({state:'visible'});
   await page.reload(); await ready(page);
   assert.equal(await resume.locator('details').getAttribute('open'),'','restored résumé preview');
   await resume.locator('summary').scrollIntoViewIfNeeded(); await overflow(page);
   await screenshot(page,`recruiter-resume-${width}`);
   assert.equal(requests.length,0,'published artifacts should open without a model request');
   await page.locator('#question-input').fill('How did you build the detector at CHANEL?');
   await page.locator('#submit-button').click();
   await page.waitForFunction(()=>document.getElementById('submit-status').textContent==='Answer ready.');
   assert.equal(requests.length,1);
   assert.equal(requests[0].postDataJSON().history.length,0);
   const projectReport = page.locator('.exchange').last().getByRole('region',{name:'Combination Outlier Detection'});
   assert.equal(await projectReport.getByRole('link',{name:'Open PDF'}).getAttribute('href'),'/assets/projects/Combination_Outlier_Detection.pdf');
   await page.close();
 });

 await check('project demo requests link directly from both interview entry points', async () => {
  const page = await browser.newPage();
  const requests = [];
  page.on('request', request => {
    if (request.url().includes('/v1/interview/')) requests.push(request);
  });
  const tryZeit = {name:'Open the live Zeit demo', exact:true};
  const tryTomorrow = {name:'Try Tomorrow You', exact:true};
  for (const path of ['/', '/interview/']) {
    await page.goto(`${site}${path}?api=${api}`);
    await ready(page);
    if (await page.locator('#clear-thread').isVisible()) await page.locator('#clear-thread').click();
    await page.getByRole('button',{name:'Try a demo',exact:true}).click();
    const latestReply = page.locator('.exchange').last();
    assert.equal(await latestReply.getByRole('link', tryZeit).getAttribute('href'), 'https://zeit-project-production.up.railway.app/');
    assert.equal(await latestReply.getByRole('link', tryTomorrow).getAttribute('href'), 'https://tomorrow-you-production.up.railway.app/');
    for (const question of ['link me t zeit', 'i wanna try it out']) {
      await page.locator('#question-input').fill(question);
      await page.locator('#submit-button').click();
      await latestReply.getByRole('link', tryZeit).waitFor();
      assert.equal(await latestReply.getByRole('link', tryTomorrow).count(), 0);
    }
  }
  assert.equal(requests.length, 0, 'demo links should work without a model request');
  await page.close();
 });

 await check('asking to try a project moves through the three that open',async()=>{
  const page=await browser.newPage();let calls=0;
  page.on('request',r=>{if(r.url().includes('/v1/interview/'))calls+=1;});
  await page.goto(`${site}/interview/?api=${api}`);await ready(page);
  const ask=async question=>{await page.locator('#question-input').fill(question);await page.locator('#submit-button').click();
    await page.locator('.exchange').filter({hasText:question}).last().waitFor();return page.locator('.exchange').last();};
  const tomorrow={name:'Try Tomorrow You',exact:true},zeit={name:'Open the live Zeit demo',exact:true},replay={name:/Condorchito/};
  const shows=async(reply,...counts)=>assert.deepEqual([await reply.getByRole('link',tomorrow).count(),await reply.getByRole('button',replay).count(),await reply.getByRole('link',zeit).count()],counts);
  await shows(await ask('Can i try one of your projects?'),1,0,0);
  await shows(await ask('another demo?'),0,1,0);
  const last=await ask('The demo of another project ?');await shows(last,0,0,1);
  assert.equal(await last.getByRole('link',zeit).getAttribute('href'),'https://zeit-project-production.up.railway.app/');
  await screenshot(page,'demo-requests');
  await shows(await ask('another one?'),1,1,1);
  await shows(await ask('Une autre démo ?'),1,1,1);
  assert.equal(calls,0);
  await page.close();
 });

 await check('stream failure offers a manual retry without a second paid request',async()=>{
  const page=await browser.newPage();
  const calls=[];
  page.on('request',req=>{if(req.url().includes('/v1/interview/'))calls.push(new URL(req.url()).pathname)});
  await page.route('**/v1/interview/stream',route=>route.fulfill({status:503,body:'Unavailable'}));
  await page.goto(`${site}/?api=${api}`);await ready(page);await page.locator('#question-input').fill('What happens when Zeit cannot fit a task?');await page.locator('#submit-button').click();
  await page.waitForFunction(()=>document.getElementById('submit-status').dataset.tone==='danger');
  assert.equal(await page.locator('.exchange').count(),1);
  assert.deepEqual(calls,['/v1/interview/stream']);
  assert.match(await page.inputValue('#question-input'),/Zeit/);
  await page.close();
 });

 await check('project reports preview in chat and repository-only projects stay honest', async () => {
  const page = await browser.newPage({viewport:{width:390,height:844}});
  await page.goto(`${site}/?api=${api}`);
  await ready(page);
  await page.locator('#question-input').fill('Can I see the CHANEL report?');
  await page.locator('#submit-button').click();
  const report = page.getByRole('region',{name:'Combination Outlier Detection'});
  assert.equal(await report.getByRole('link',{name:'Open PDF'}).getAttribute('href'), '/assets/projects/Combination_Outlier_Detection.pdf');
  await report.getByText('Preview report',{exact:true}).click();
  await report.getByRole('img',{name:'First page of Combination Outlier Detection'}).waitFor();
  await overflow(page);
  await accessibility(page);
  await screenshot(page,'chat-project-report-mobile');
  await page.reload();
  await ready(page);
  assert.equal(await report.locator('details').getAttribute('open'),'');
  await page.locator('#question-input').fill('Can I see the Zeit report?');
  await page.locator('#submit-button').click();
  const latest = page.locator('.exchange').last();
  assert.equal(await latest.getByRole('link',{name:'Open repository'}).getAttribute('href'), 'https://github.com/alexandre-sdd/zeit-project');
  assert.equal(await latest.locator('.artifact-panel').count(),0);
  await page.goto(`${site}/work/#career-crm`);
  await page.locator('#case-studies').getByRole('heading',{name:'Career CRM',exact:true}).waitFor();
  for (const id of ['childcare-deserts-nyc','appointment-scheduling-dynamics','emerging-market-fx-forecasting','dna-plasmid-closure','luma']) {
    assert.equal(await page.locator(`#case-studies #${id}`).count(),1);
  }
  assert.equal(await page.locator('#academic-work #deep-learning-evaluation').count(),1);
  const fx = page.locator('#emerging-market-fx-forecasting');
  assert.match(await fx.innerText(), /Private · Work in progress/);
  assert.equal(await fx.locator('a').count(),0);
  assert.equal(await page.locator('#zeit-project a[href*="README.md"]').count(),0);
  await page.close();
 });

 for(const width of [1280,390,320]) await check(`unavailable service at ${width}px`,async()=>{
  const page=await browser.newPage({viewport:{width,height:width===1280?720:844}});
  await page.route('http://127.0.0.1:9/**',route=>route.abort('connectionrefused'));
  await page.goto(`${site}/?api=http://127.0.0.1:9`);await ready(page);
  assert.ok(await page.locator('#service-notice').isVisible());await overflow(page);await accessibility(page);await screenshot(page,`after-unavailable-${width}`);
  await page.locator('#question-input').fill('My saved question');await page.locator('#submit-button').click();
  await page.waitForFunction(()=>document.getElementById('submit-status').dataset.tone==='danger');
  assert.equal(await page.locator('#question-input').inputValue(),'My saved question');
  await page.close();
 });

 await check('no JavaScript: Work, résumé, projects and career remain reachable',async()=>{
  const context=await browser.newContext({javaScriptEnabled:false,viewport:{width:390,height:844}});const page=await context.newPage();
  await page.goto(site);await page.locator('noscript strong').waitFor({state:'visible'});
  assert.equal(await page.locator('.identity-nav a:last-child').getAttribute('href'),'/assets/resume/resume_april.pdf');
  await screenshot(page,'after-no-js-390');
  await page.locator('.identity-contact summary').click();
  await page.locator('.menu-work').click();
  await page.waitForURL('**/work/');assert.ok((await page.locator('#projects').innerText()).includes('CHANEL'));
  assert.ok((await page.locator('#experience').innerText()).includes('68 validated price changes'));assert.equal(await page.locator('#education-0').count(),1);
  await screenshot(page,'after-work-no-js-390');await context.close();
 });

 await check('keyboard flow, draft persistence, legacy anchors and interview alias',async()=>{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  await page.goto(`${site}/interview/?api=${api}`);await ready(page);
  await page.keyboard.press('Tab');assert.equal(await page.locator(':focus').innerText(),'Skip to interview');
  await page.keyboard.press('Tab');assert.equal(await page.locator(':focus').innerText(),'Work');
  await page.keyboard.press('Tab');assert.equal(await page.locator(':focus').innerText(),'Résumé');
  await page.keyboard.press('Tab');assert.equal(await page.locator(':focus').innerText(),'Contact');
  await page.keyboard.press('Enter');
  for(const name of ['Email Alexandre','LinkedIn','GitHub']) {
    await page.keyboard.press('Tab');assert.equal(await page.locator(':focus').innerText(),name);
  }
  await page.keyboard.press('Tab');assert.equal(await page.locator(':focus').getAttribute('id'),'question-input');
  assert.notEqual(await page.locator('#interview-form').evaluate(el=>getComputedStyle(el).outlineStyle),'none');
  await page.keyboard.type('   ');await page.keyboard.press('Enter');
  assert.equal(await page.locator('#question-input').inputValue(),'   ');
  assert.equal(await page.locator('.exchange').count(),0);
  await page.locator('#question-input').fill('');
  await page.keyboard.type('A keyboard question');await page.keyboard.press('Shift+Enter');await page.keyboard.type('with a second line');
  assert.ok((await page.locator('#question-input').inputValue()).includes('\n'));
  await page.reload();await ready(page);assert.ok((await page.locator('#question-input').inputValue()).includes('A keyboard question'));
  await page.goto(`${site}/index.html#experience`);await page.waitForURL('**/work/#experience');await page.close();
 });

 // Long-answer fixture uses published CHANEL facts. It exercises pacing and
 // scrolling; it does not stand in for model-answer quality or live API QA.
 const payload=JSON.parse(await fs.readFile(new URL('../docs/redesign/long-answer-fixture.json',import.meta.url),'utf8'));
 const identity={mode:'mock',protocol:'semantic-v2',role:{id:'auto'}};
 const requests=[];
 const frame=event=>'data: '+JSON.stringify(event)+'\n\n';
 let scenario='long';
 const fixtureServer=http.createServer(async(req,res)=>{
   res.setHeader('Access-Control-Allow-Origin',new URL(site).origin);res.setHeader('Access-Control-Allow-Headers','content-type');
   if(req.method==='OPTIONS'){res.end();return;}
   if(req.url==='/v1/health' || req.url==='/v1/config'){const response=await fetch(api+req.url);res.setHeader('Content-Type','application/json');res.end(await response.text());return;}
   res.setHeader('Content-Type','text/event-stream');res.setHeader('Cache-Control','no-cache');res.flushHeaders();
   let body='';
   for await(const chunk of req)body+=chunk;
   requests.push(JSON.parse(body));
   res.write(frame({type:'meta',...identity,projectsUsed:[],citations:[]}));
   const current=scenario;
   const reply=current==='long'?payload:
     current==='gap'?{answer:'Je ne peux pas confirmer ce résultat.',grounding:'withheld',unanswered:true,language:'fr'}:
     current==='recovery'?{
       answer:'I tested the load. I have no measured baseline.',grounding:'reconstructed',language:'en',
       citations:[{id:'p:batch',title:'Batch study',sourceType:'project',publicUrl:'/work/#projects'}],
       profileSources:[{id:'bio:setup',text:'I set up the test.'}]
     }:{answer:'UNFINISHED_CANARY'};
   if(current==='long')await delay(400);
   res.write(frame({type:'token',text:reply.answer}));
   if(current==='long'||current==='interrupt')await delay(400);
   if(current==='interrupt'){res.end();return;}
   res.write(frame({type:'done',payload:{...reply,...identity}}));
   res.end(current==='tail'?'data: {\n\n':'');
 });
 await new Promise(resolve=>fixtureServer.listen(0,'127.0.0.1',resolve));
 const fixtureUrl=site+'/?api=http://127.0.0.1:'+fixtureServer.address().port;
 try {
  for(const width of [1280,390,320]) await check(`atomic answer timing, sources, scroll and reduced motion at ${width}px`,async()=>{
    const page=await browser.newPage({viewport:{width,height:width===1280?720:844},reducedMotion:'reduce'});
    await page.goto(fixtureUrl);await ready(page);
    await page.evaluate(()=>document.fonts.ready);
    const opening=await page.locator('#interview-form').boundingBox();
    const landscape=await page.locator('.interview-stage').evaluate(el=>getComputedStyle(el,'::before').backgroundImage);
    assert.ok(landscape.includes('/assets/skyline/'));
    await page.evaluate(()=>{
      document.querySelector('#interview-form').addEventListener('submit',()=>{
        const start=performance.now();
        const timing=window.replyTiming={};
        const observer=new MutationObserver(()=>{
          const answer=document.querySelector('.answer');
          if(!answer)return;
          if(!answer.textContent && getComputedStyle(answer,'::before').content.includes('Answering')){
            timing.waitingMs??=Math.round(performance.now()-start);
          }
          if(answer.textContent){
            timing.verifiedMs=Math.round(performance.now()-start);
            timing.firstCharacters=answer.textContent.length;
            Promise.allSettled(answer.getAnimations({subtree:true}).map(a=>a.finished)).then(()=>{
              timing.renderedMs=Math.round(performance.now()-start);
            });
            requestAnimationFrame(()=>requestAnimationFrame(()=>{
              timing.readableMs=Math.round(performance.now()-start);
            }));
            observer.disconnect();
          }
        });
        observer.observe(document.querySelector('#conversation'),{subtree:true,childList:true});
      },{capture:true,once:true});
    });
    await page.locator('#question-input').fill('Why did CHANEL need two anomaly detectors?');await page.locator('#submit-button').click();
    await page.waitForFunction(()=>window.replyTiming?.waitingMs!==undefined);
    const background=await page.locator('.interview-layout').evaluate(el=>{
      const style=getComputedStyle(el,'::before');
      return {image:style.backgroundImage,position:style.position};
    });
    assert.deepEqual(background,{image:landscape,position:'fixed'});
    assert.equal(await page.locator('.discussion #conversation').count(),1);
    assert.equal(await page.locator('.discussion #interview-form').count(),0);
    assert.equal(await page.evaluate(()=>scrollY),0,'first turn should keep the header in view');
    const reply=await page.locator('#interview-form').boundingBox();
    assert.equal(reply.width,opening.width);
    assert.ok(reply.height>=(width>700?62:58),'keep room for a wrapped placeholder while busy');
    assert.equal(await page.locator('.answer').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(234, 244, 245)');
    assert.equal(await page.locator('#submit-button').getAttribute('aria-busy'),'true');
    assert.equal(await page.locator('.message-details').count(),0);
    assert.equal(await page.locator(':focus').getAttribute('id'),'question-input');
    await page.keyboard.insertText('How did you validate the results?');
    const dock=await page.locator('#interview-form').boundingBox();
    assert.ok(dock.y>=0 && dock.y+dock.height<=page.viewportSize().height,'reply composer is outside the viewport during streaming');
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.waitForFunction(()=>window.replyTiming?.readableMs!==undefined);
    const timing=await page.evaluate(()=>window.replyTiming);
    assert.ok(timing.readableMs>=800,'readable text before the gated completion');
    assert.equal(timing.firstCharacters,payload.answer.replace(/\n\s*\n/g,'').replaceAll('**','').length);
    await page.waitForFunction(()=>document.getElementById('submit-status').textContent.startsWith('Answer ready'));
    assert.equal(await page.locator('#question-input').inputValue(),'How did you validate the results?');
    assert.equal(await page.locator(':focus').getAttribute('id'),'question-input');
    await page.locator('#question-input').fill('');
    assert.equal((await page.locator('#interview-form').boundingBox()).height,width>700?62:58,'keep original single-line reply height');
    assert.ok((await page.evaluate(()=>scrollY))<8,'stream stole the reader scroll position');
    assert.equal(await page.evaluate(()=>document.getAnimations().length),0);await overflow(page);await accessibility(page);
    const thread=page.locator('#thread-scroll');
    const beforeScroll=await page.locator('#interview-form').boundingBox();
    const offset=await thread.evaluate(el=>{el.scrollTop=120;return el.scrollTop});
    assert.ok(offset>0,'history must scroll independently');
    assert.equal((await page.locator('#interview-form').boundingBox()).y,beforeScroll.y);
    await page.reload();await ready(page);
    await page.waitForFunction(y=>Math.abs(document.querySelector('#thread-scroll').scrollTop-y)<2,offset);
    await thread.evaluate(el=>{el.scrollTop=0});
    await screenshot(page,`after-long-answer-${width}`);
    await page.locator('.message-details summary').click();
    await page.locator('.evidence-list').scrollIntoViewIfNeeded();
    await screenshot(page,`after-sources-${width}`);await accessibility(page);
    const result={characters:(await page.locator('.answer').innerText()).length,fixture:true,delayMs:800,...timing};await page.close();return result;
  });
  await check('verified answer streams visually, identity resets stale hints and one quiet notice follows the reply',async()=>{
    scenario='long';
    const page=await browser.newPage({reducedMotion:'no-preference'});
    await page.goto(fixtureUrl);await ready(page);
    const count=requests.length;
    const submit=async text=>{
      await page.fill('#question-input',text);
      await page.click('#submit-button');
    };
    await submit('Show the method.');
    await page.waitForFunction(()=>document.querySelector('.answer')?.textContent.length>0);
    const reveal=await page.locator('.answer').evaluate(body=>({
      animations:body.getAnimations({subtree:true}).length,
      hidden:getComputedStyle([...body.querySelectorAll('span')].at(-1)).opacity,
      send:!document.querySelector('#submit-button').disabled,
      clear:!document.querySelector('#clear-thread').disabled,
      sources:Boolean(document.querySelector('.message-details')),
      height:body.clientHeight
    }));
    assert.ok(reveal.hidden==='0' && reveal.animations>0 && reveal.send && reveal.clear && reveal.sources);
    assert.equal(await page.locator('.answer').textContent(),payload.answer.replace(/\n\s*\n/g,'').replaceAll('**',''));
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.waitForFunction(()=>!document.querySelector('.answer').getAnimations({subtree:true}).length);
    assert.equal(await page.locator('.answer').evaluate(body=>body.clientHeight),reveal.height);
    for(const text of ['Hey who are you?', 'Why?', 'Are you not AI-lexandre?', 'Bonjour, qui êtes-vous ?']){
      await submit(text);
      assert.match(await page.locator('.answer').last().textContent(),/portfolio/);
      assert.equal(await page.locator('.ai-notice:visible').count(),1);
    }
    assert.equal(await page.locator('.ai-notice em').last().evaluate(el=>getComputedStyle(el).fontStyle),'italic');
    assert.match(await page.locator('.ai-notice').last().innerText(),/erreurs/);
    assert.equal(requests.length,count+1);
    await page.close();
  });
  await check('ready-made résumé and demo answers appear progressively, and at once with reduced motion',async()=>{
    const page=await browser.newPage({reducedMotion:'no-preference'});
    await page.goto(fixtureUrl);await ready(page);
    const count=requests.length;
    const ask=async text=>{
      const answers=await page.locator('.answer').count();
      await page.fill('#question-input',text);
      // Read in the same task as the click, before any animation can finish.
      return page.evaluate(before=>{
        document.querySelector('#submit-button').click();
        const all=[...document.querySelectorAll('.answer')],body=all.at(-1);
        return {added:all.length-before,animations:body.getAnimations({subtree:true}).length,text:body.textContent,
          last:getComputedStyle([...body.querySelectorAll('span')].at(-1)??body).opacity};
      },answers);
    };
    for(const text of ['resume','Can i try one of your projects?','another demo?','Montre-moi une démo']){
      const shown=await ask(text);
      assert.ok(shown.added===1 && shown.animations>0 && shown.last==='0' && shown.text.length>20,text+JSON.stringify(shown));
    }
    await page.emulateMedia({reducedMotion:'reduce'});
    const still=await ask('resume');
    assert.ok(still.added===1 && still.animations===0 && still.last==='1',JSON.stringify(still));
    assert.equal(requests.length,count);
    await page.close();
  });
  await check('long thread cannot extend the document below the tools band',async()=>{
    const page=await browser.newPage({viewport:{width:1318,height:895}});
    await page.goto(fixtureUrl);await ready(page);
    for(let i=0;i<18;i++){
      await page.fill('#question-input','Who are you?');
      await page.click('#submit-button');
    }
    const reading=await page.locator('#thread-scroll').evaluate(el=>{el.scrollTop=100;return el.scrollTop});
    await page.fill('#question-input','Who are you?');
    await page.click('#submit-button');
    assert.ok(reading>0 && Math.abs(await page.locator('#thread-scroll').evaluate(el=>el.scrollTop)-reading)<2);
    for(const width of [1318,390]){
      await page.setViewportSize({width,height:895});
      for(const expanded of [false,true]){
        const metrics=await page.evaluate(open=>{
          document.querySelector('.role-settings').open=open;
          const thread=document.querySelector('#thread-scroll');
          thread.scrollTop=thread.scrollHeight;
          window.scrollTo(0,document.documentElement.scrollHeight);
          return {bottom:document.querySelector('.interview-tools').getBoundingClientRect().bottom,
            height:innerHeight,thread:thread.scrollTop,outer:scrollY,bounce:getComputedStyle(document.documentElement).overscrollBehaviorY};
        },expanded);
        assert.ok(metrics.thread>0 && metrics.outer>0);
        assert.ok(Math.abs(metrics.bottom-metrics.height)<2,JSON.stringify(metrics));
        assert.equal(metrics.bounce,'auto');
      }
    }
    await page.close();
  });
  await check('interrupted or malformed SSE never reaches the DOM, session or next request',async()=>{
    const page=await browser.newPage();
    await page.goto(fixtureUrl);await ready(page);
    for(const mode of ['interrupt','tail']){
      scenario=mode;
      const count=requests.length;
      await page.evaluate(()=>{
        window.leak=false;
        new MutationObserver(()=>{
          if(document.querySelector('#conversation').textContent.includes('UNFINISHED_CANARY'))window.leak=true;
        }).observe(document.querySelector('#conversation'),{childList:true,subtree:true});
      });
      await page.locator('#question-input').fill(mode==='tail'?'Comment faire ?':'Reset a cooling coil?');
      await page.locator('#submit-button').click();
      await page.waitForFunction(()=>document.getElementById('submit-status').dataset.tone==='danger');
      assert.equal(await page.evaluate(()=>window.leak),false);
      if(mode==='tail')assert.match(await page.locator('.answer').textContent(),/indisponible/);
      assert.equal(await page.locator('.answer').evaluate(body=>body.getAnimations({subtree:true}).length),0);
      assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(sessionStorage)),/UNFINISHED_CANARY/);
      assert.equal(requests.length,count+1);
      assert.deepEqual(requests.at(-1).history,[]);
      await page.reload();await ready(page);
      assert.equal(await page.locator('.exchange').count(),0);
    }
    await page.close();
  });
  await check('reconstructed answer and unanswered correction survive reload across a private pause',async()=>{
    const page=await browser.newPage();
    await page.goto(fixtureUrl);await ready(page);
    const calls=requests.length;
    const submit=async text=>{
      await page.locator('#question-input').fill(text);
      await page.locator('#submit-button').click();
      await page.waitForFunction(()=>document.getElementById('submit-status').textContent==='Answer ready.');
    };
    scenario='recovery';
    await submit('What was the test load?');
    scenario='gap';
    const correction='Je retire la contrainte de débit. Quel gain observé ?';
    await submit(correction);
    await submit('Check my calendars');
    await submit('Tuesday at 16:40 UTC');
    assert.equal(requests.length,calls+2);
    assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(sessionStorage)),/16:40|Check my calendars/);
    await page.reload();await ready(page);
    assert.equal(await page.locator('.exchange').count(),3);
    await page.locator('.resume-interview').last().click();
    assert.equal(await page.locator('.message-details').count(),2);
    scenario='recovery';
    await submit('Which limit still applies?');
    assert.equal(requests.length,calls+3);
    const follow=requests.at(-1);
    assert.deepEqual(follow.history,[
      {role:'user',content:'What was the test load?'},
      {role:'assistant',content:'I tested the load. I have no measured baseline.'}
    ]);
    assert.deepEqual(follow.journal.references,['p:batch','bio:setup']);
    assert.deepEqual(follow.journal.recentTurns,[1]);
    assert.deepEqual(follow.journal.earlier,[{turn:2,text:correction,unanswered:true}]);
    assert.doesNotMatch(JSON.stringify(follow),/16:40|calendar|confirmer/);
    await page.close();
  });
 } finally {await new Promise(resolve=>fixtureServer.close(resolve));}
} finally {
 await browser.close();
 await fs.writeFile(new URL('verification.json',report),JSON.stringify({results},null,2)+'\n');
}
if(results.some(r=>!r.pass))process.exitCode=1;

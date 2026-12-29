// Exercise the committed browser configuration without contacting Railway.
// Every browser request is intercepted. Only the loopback preview receives traffic.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const origin='http://127.0.0.1:'+Number(process.env.RECRUITER_PORT||18765);
const site='https://portfolio.invalid';
const config=readFileSync('interview/config.js','utf8');
const railway=config.match(/apiBaseUrl: "(https:\/\/[^"]+)"/)[1];
const nativeConfig={protocol:'semantic-v2',defaultRoleId:'auto',roles:[{id:'auto',label:'Automatic'}]};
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
    const errors=[],posts=[],bodies=[];
    let dropFrame=true;
    let stale=width===1280;
    const gate=Promise.withResolvers();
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
        bodies.push(req.postDataJSON());
      }
      if(path==='/interview/config.js')return route.fulfill({contentType:'application/javascript',body:config});
      if(stale&&path==='/v1/config'){
        await gate.promise;
        return route.fulfill({headers,json:nativeConfig});
      }
      if(dropFrame && path.startsWith('/assets/condorchito/') && path.endsWith('.png')){
        dropFrame=false;
        return route.abort();
      }
      const res=await page.request.fetch(origin+path,{method:req.method(),data:req.postDataBuffer()||undefined,
        headers:{'content-type':req.headers()['content-type']||'application/json'},maxRedirects:0});
      if(!res.ok())errors.push(path);
      return route.fulfill({status:res.status(),body:await res.body(),headers:{...headers,'content-type':res.headers()['content-type']}});
    });
    await page.goto(site+'/?dev&api=http://localhost:9000',{waitUntil:'domcontentloaded'});
    if(stale){
      await page.fill('#question-input','Question before the service is ready');
      await page.click('#submit-button');
      await page.waitForSelector('#submit-button:disabled');
      gate.resolve();
      await page.waitForSelector('#service-notice:visible');
      await page.waitForSelector('#submit-button:enabled');
      assert.match(await page.innerText('#service-notice'),/different version/);
      assert.equal(await page.inputValue('#question-input'),'Question before the service is ready');
      assert.deepEqual(posts,[]);
      stale=false;
      await page.click('#reconnect');
    }
    await page.waitForFunction(()=>document.querySelector('#dev-status').textContent.includes('mode: mock'));
    assert.ok(await page.isHidden('#dev-panel'));
    await page.fill('#question-input','Did you use AI agents at Tiffany?');
    await page.click('#submit-button');
    await page.waitForFunction(()=>document.querySelector('#submit-status').textContent.startsWith('Answer ready'));
    assert.equal(await page.inputValue('#role-picker'),'ai-engineer');
    assert.equal(bodies[0].roleId,'ai-engineer');
    const offer=page.locator('.bob-open:visible, .conversation button:text-is("Watch Condorchito use a booking form"):visible').first();
    await page.fill('#question-input','Keep this draft');
    await offer.click();
    assert.equal(await page.inputValue('#question-input'),'Keep this draft');
    await page.waitForSelector('#bob-play:text-is("Retry")');
    await page.click('#bob-play');
    await page.locator('#bob-shot').evaluate(img=>img.decode());
    await page.click('.playing-here .bob-full');
    await page.click('#bob-close');
    await page.waitForSelector('.conversation #bob-shot');
    const lab=page.getByRole('link',{name:'Open the simulation lab'}).first();
    assert.equal(await lab.getAttribute('href'),'/booking/journey.html#sandbox');
    await page.fill('#question-input','Can we meet on Tuesday at 13:15 with private-canary?');
    await page.click('#submit-button');
    await page.getByRole('button',{name:'Back to interview'}).waitFor();
    assert.equal(await page.locator('.bob-time,.live-screen').count(),0);
    await page.fill('#question-input','Another private-canary draft');
    assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(sessionStorage)),/private-canary|13:15/);
    await page.reload();
    await page.getByRole('button',{name:'Back to interview'}).waitFor();
    assert.equal(await page.inputValue('#question-input'),'');
    await page.fill('#question-input','Another private-canary, earlier if possible');
    await page.click('#submit-button');
    assert.equal(posts.length,1);
    await page.getByRole('button',{name:'Back to interview'}).click();
    assert.equal(await page.locator('.resume-interview').count(),0);
    await page.fill('#question-input','What did you work on at CHANEL?');
    await page.click('#submit-button');
    await page.waitForFunction(()=>document.querySelector('#submit-status').textContent.startsWith('Answer ready'));
    assert.equal(bodies[1].history.length,2);
    assert.match(bodies[1].history[0].content,/Tiffany/);
    assert.doesNotMatch(JSON.stringify(bodies),/private-canary|13:15/);
    assert.ok(!bodies[1].journal);assert.ok(bodies[1].memoryState);
    await lab.click();
    await page.waitForSelector('#sandbox:not([hidden])');
    assert.equal(await page.inputValue('#to'),'14:00');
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
    console.log('PASS',width,'public routing, mock chat, replay recovery, private pause, lab and calendar frames',count);
    await page.close();
  }

}finally{await browser.close()}

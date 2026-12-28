import {chromium} from 'playwright';
import assert from 'node:assert/strict';

import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const origin='http://127.0.0.1:'+(process.env.RECRUITER_PORT||18765);
const axe=readFileSync('node_modules/axe-core/axe.min.js','utf8');
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage();
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',err=>errors.push(err.name));
  page.on('response',res=>{if(res.status()>=400)errors.push(res.status())});
  await page.route('**/*',route=>{
    const req=route.request();
    return new URL(req.url()).origin===origin&&req.method()==='GET'?route.continue():route.abort();
  });
  const capture=async name=>{
    if(process.env.BOB_SCREEN)await page.screenshot({path:process.env.BOB_SCREEN+'/'+name+'.png'});
  };
  const manifest=JSON.parse(readFileSync('assets/condorchito/runs.json'));
  assert.equal(manifest.length,3);
  assert.equal(manifest.flatMap(r=>r.frames).length,28);
  for(const r of manifest)for(const f of r.frames){
    const hash=createHash('sha256').update(readFileSync('assets/condorchito/'+f.file)).digest('hex');
    assert.equal(hash,f.sha256);
  }
  for(const [width,height] of [[1366,800],[390,844],[320,740]]){
    await page.setViewportSize({width,height});
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.goto(origin+'/index.html');
    if(await page.isVisible('#clear-thread'))await page.click('#clear-thread');
    await page.click('.bob-open');
    await page.waitForSelector('.conversation #bob-shot[src]');
    assert.equal(await page.locator('.question').count(),0);
    assert.ok(await page.isHidden('#bob-desk'));
    assert.ok(await page.evaluate(()=>document.querySelector('#thread-scroll').scrollWidth<=document.querySelector('#thread-scroll').clientWidth));
    await capture('inline-'+width);
    await page.click('.playing-here .bob-full');
    await page.waitForSelector('#bob-shot[src]');
    assert.equal(await page.innerText('#bob-play'),'Play');
    for(const run of manifest){
      await page.click('#bob-case [data-run="'+run.key+'"]');
      assert.ok(await page.isHidden('#bob-outcome'));
      for(const [i,f] of run.frames.entries()){
        if(i)await page.click('#bob-next');
        await page.locator('#bob-shot').evaluate(img=>img.decode());
        assert.equal(await page.getAttribute('#bob-shot','src'),'/assets/condorchito/'+f.file);
        assert.equal(await page.getAttribute('#bob-expand','href'),'/assets/condorchito/'+f.file);
        assert.equal(await page.isVisible('#bob-outcome'),i===run.calls-1);
        assert.ok(await page.evaluate(()=>document.querySelector('dialog').scrollWidth<=innerWidth));
      }
      assert.match(await page.innerText('#bob-outcome'),run.pass?/Passed/:/Failed/);
      const frame=await page.locator('.bob-frame').boundingBox();
      const expand=await page.locator('#bob-expand').boundingBox();
      assert.ok(expand.y>=frame.y+frame.height,'Enlarge must not obscure the recording');
      await capture(run.key+'-'+width);
      await page.click('#bob-prev');
      assert.ok(await page.isHidden('#bob-outcome'));
    }
    await page.click('#bob-links a:first-child');
    await page.waitForURL('**/condorchito.html');
    await page.evaluate(()=>document.fonts.ready);
    await capture('case-'+width);
    await page.locator('details').evaluateAll(ds=>ds.forEach(d=>d.open=true));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.evaluate(axe);
    const issues=await page.evaluate(async()=>(await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})).violations.map(v=>v.id));
    assert.deepEqual(issues,[]);
    await page.click('.intro .watch');
    await page.waitForSelector('#bob-desk[data-run=time] #bob-shot[src]');
    await page.keyboard.press('Escape');
    await page.goto(origin+'/work/');
    await page.click('a[href="/condorchito.html"]');
    await page.waitForURL('**/condorchito.html');
  }
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.goto(origin+'/interview/');
  if(await page.isVisible('#clear-thread'))await page.click('#clear-thread');
  await page.click('.bob-open');
  await page.waitForFunction(()=>document.querySelector('#bob-seek').valueAsNumber===1);
  await page.click('#bob-play');
  await page.click('.playing-here .bob-full');
  assert.equal(await page.inputValue('#bob-seek'),'1');
  await page.click('#bob-links a:last-child');
  await page.waitForSelector('#cases option',{state:'attached'});
  const totals=await page.evaluate(async()=>{
    const runs=await (await fetch('/booking/results/journey/tests.json')).json();
    const select=document.querySelector('#cases');
    const img=document.querySelector('#shot');
    let frames=0,review=false;
    for(const [index,run] of runs.entries()){
      select.selectedIndex=index;
      select.dispatchEvent(new Event('change'));
      for(const step of run.steps){
        document.querySelector('#steps').children[step.n].click();
        await img.decode();
        if(img.hidden||!img.naturalWidth||!img.src.endsWith('/'+run.id+'/'+step.n+'.png'))throw Error('Missing frame');
        if(run.c.name==='Late afternoon'&&step.n===17&&step.title==='Review')review=true;
        frames++;
      }
    }
    const health=await fetch('/v1/health');
    if(!health.ok||(await health.json()).mode!=='mock')throw Error('Mock API unavailable');
    return {runs:runs.length,frames,review};
  });
  assert.deepEqual(totals,{runs:14,frames:186,review:true});
  assert.deepEqual(errors,[]);
  console.log(totals);
}finally{await browser.close()}

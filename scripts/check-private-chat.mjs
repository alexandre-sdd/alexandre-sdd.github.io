import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {addDays,clock,weeksAhead} from '../interview/schedule.js';
const origin='http://127.0.0.1:18777';
const browser=await chromium.launch({channel:'chrome'});
try{
 const page=await browser.newPage({viewport:{width:1366,height:840}});
 page.setDefaultTimeout(20000);
 const errors=[],routes=[],reports=[];
 page.on('pageerror',err=>errors.push(err.name));
 await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!==origin){errors.push('external request');return route.abort()}
   routes.push(url.pathname);
   return route.continue();
 });
 page.on('response',async r=>{
   if(r.status()>=400)errors.push(r.status());
   if(r.url().endsWith('/journey/progress')){const {step,fields,ready,failed}=await r.json();reports.push({step,fields,ready,failed})}
 });
 async function ask(text){
   await page.fill('#question-input',text);
   await page.click('#submit-button');
 }
 await page.goto(origin+'/');
 await page.waitForSelector('.private-mode');
 await page.waitForFunction(()=>document.querySelector('#dev-status').textContent.includes('mode: mock'));
 await ask('Tell me about your work at Tiffany.');
 await page.waitForFunction(()=>document.querySelector('#submit-status').textContent.startsWith('Answer ready'));
 const weekly=page.waitForResponse(r=>r.url().endsWith('/journey/week'));
 await page.click('.bob-open');
 const {slots}=await (await weekly).json();
 await page.locator('.live-option').first().waitFor();
 console.log('Both calendars checked in chat. Available choices shown.');
 const monday=weeksAhead()[0];
 const all=Array.from({length:175},(_,i)=>({date:addDays(monday,Math.floor(i/35)),time:clock(540+(i%35)*15)}));
 const busy=all.find(s=>!slots.some(a=>a.date===s.date&&a.time===s.time));
 assert.ok(busy,'Expected a busy test slot');
 const conflict=page.waitForResponse(r=>r.url().endsWith('/journey/private'));
 await ask('Can we meet on '+busy.date+' at '+busy.time+' UTC?');
 const plan=await (await conflict).json();
 assert.ok(!plan.key&&plan.alternatives.length>0);
 await page.waitForSelector('.exchange:last-child .live-option');
 assert.ok(!routes.includes('/journey/progress'));
 console.log('Conflict stopped before navigation. Alternatives offered.');
 const start=page.waitForResponse(r=>r.url().endsWith('/journey/private'));
 const free=slots.find(s=>s.time==='10:30')||slots[0];
 await ask('What about '+free.date+' at '+free.time+' UTC?');
 const second=await (await start).json();
 assert.ok(second.key,'No live job returned');
 console.log('Free alternative rechecked. Running offline 4B.');
 const last=page.locator('.exchange').last();
 await last.locator('.live-screen img').waitFor({timeout:80000});
 await last.locator('.live-screen img').evaluate(img=>img.decode());
 console.log('Live Easy!Appointments frame decoded.');
 await page.waitForFunction(()=>document.querySelector('.exchange:last-child .live-progress')?.textContent.includes('Nothing booked'),null,{timeout:210000});
 console.log('Result',reports.at(-1),'visible steps',new Set(reports.map(r=>r.step).filter(Number.isInteger)).size,'UI errors',errors);
 assert.ok(reports.at(-1)?.ready&&reports.at(-1).fields===5);
 assert.equal(routes.filter(r=>r.startsWith('/v1/interview/')).length,1);
 assert.equal(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('ai-lexandre-conversation-v1')).messages.some(m=>m.handoff==='live')),false);
 assert.deepEqual(errors,[]);
 console.log('PASS private chat, conflict, free slot, review, privacy');
}finally{await browser.close()}

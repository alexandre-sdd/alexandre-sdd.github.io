import {traceRun} from './trace.mjs';
import {mkdirSync,copyFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {prepare,selectTime} from './calendar.mjs';
import {log} from './log.mjs';
const dayMs=86400000;
export const names=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
export const iso=d=>new Date(d).toISOString().slice(0,10);
export function week(start){
 const ms=Date.parse(start+'T00:00:00Z');
 if(!Number.isFinite(ms)||iso(ms)!==start||new Date(ms).getUTCDay()!==1)throw Error('Invalid Monday');
 return Array.from({length:7},(_,i)=>({date:iso(ms+i*dayMs),weekday:names[(i+1)%7]}))
}
export function requested(c){
 return week(c.monday).filter(x=>c.days.includes(x.weekday)).at(c.lastDay?-1:0)?.date
}
export const longDate=day=>new Date(day+'T00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',month:'long',day:'numeric',year:'numeric'});
export function values(c,id){
 return {first:c.first,last:c.family,email:c.first.toLowerCase()+'.'+id.slice(0,6)+'@example.invalid',phone:'55501'+id.slice(-3).replace(/[a-f]/g,'0'),notes:'Lab-'+id.slice(0,8)}
}
export const gridTask='Each control has a navy square with a white letter A through J. Identify the letter inside each requested control. For First Name, Last Name, Email, Phone Number, Notes and Next, replace each ? with its single uppercase letter. Output exactly this JSON structure: {"first":"?","last":"?","email":"?","phone":"?","notes":"?","next":"?"}.';
const controls={first:'first-name',last:'last-name',email:'email',phone:'phone-number',notes:'notes',next:'button-next-3'};
export function validPoint(point){
 return Array.isArray(point)&&point.length===2&&point.every(n=>Number.isInteger(n)&&n>=0&&n<1000)
}
export function fieldMap(raw,v){
 if(!raw||typeof raw!=='object')return null;
 const keys={firstname:'first',lastname:'last',email:'email',phonenumber:'phone',notes:'notes'};
 const mapped={};
 for(const [k,val] of Object.entries(raw)){
  const key=keys[k.toLowerCase().replace(/[^a-z]/g,'')];
  if(!key||val!==v[key])return null;
  mapped[key]=val;
 }
 return Object.keys(v).every(k=>mapped[k]===v[k])?mapped:null
}
export async function journey(page,engine,c,emit=()=>{},options={}){
 if(engine.model!=='4b'||!c.personal)throw Error('Only local private review runs allowed');
 const trace=options.trace??traceRun(engine.model,{privateRun:!!c.personal});
 engine=trace.wrap(engine);

 const id=randomUUID(),dir='booking/local/journey/'+id;
 mkdirSync(dir,{recursive:true});
 const r={id,traceId:trace.id,c,steps:[],stage:'loading',ready:false};
 const start=performance.now();
 const frame=async title=>{
  const n=r.steps.length,path=dir+'/'+n+'.png';
  await page.mouse.move(2,2);await page.screenshot({path});
  const step={n,title};r.steps.push(step);r.stage=title;trace.event('step',{n,title});emit(r);
  return {path,step}
 };
 const update=(step,detail,point)=>{Object.assign(step,{detail,point,ms:Math.round(performance.now()-start)});emit(r)};
 const pointClick=async (p,selector)=>{
  if(!validScreen(p)){trace.event('click',{allowed:false,reason:'invalid_point'});return false;}
  const allowed=await page.evaluate(([x,y,selector])=>!!document.elementFromPoint(x,y)?.closest(selector),[...p,selector]);
  trace.event('click',{allowed,reason:allowed?undefined:'wrong_target'});
  if(!allowed)return false;
  await page.mouse.click(...p);return true
 };
 const validScreen=p=>Array.isArray(p)&&p.length===2&&p[0]>=0&&p[0]<1120&&p[1]>=0&&p[1]<896;
 let eCode;
 const fail=reason=>{throw Object.assign(Error(reason),{controlled:true})};
 try{
  const initial=options.benchmark && options.offlineFixture ? {day:null} : await prepare(page,{reviewOnly:true,trace});
  r.initial=initial.day;
  const panel=page.locator('.flatpickr-calendar');
  async function crop(){
   const box=await panel.boundingBox(),file=dir+'/month.png';
   await page.screenshot({path:file,clip:box});return {file,box}
  }
  const choices=week(c.monday).map(x=>x.weekday+' '+x.date).join('; ');
  const plan=await frame('Choose a date');
  const question='Week options: '+choices+'. Select the '+(c.lastDay?'latest':'earliest')+' date that falls on '+c.days.join(' or ')+'. Return only YYYY-MM-DD.';
  const select=await engine.predict((await crop()).file,question,'date');
  r.date=select.value;
  update(plan.step,r.date||'Invalid date');
  if(r.date!==requested(c)){
   const retry=await frame('Compare the weekdays again');
   const options=week(c.monday).filter(x=>c.days.includes(x.weekday));
   const prompt='Available choices: '+options.map(x=>x.date+' ('+x.weekday+')').join(', ')+'. Which date comes '+(c.lastDay?'last':'first')+' chronologically? Return only YYYY-MM-DD.';
   r.date=(await engine.predict((await crop()).file,prompt,'date')).value;
   update(retry.step,r.date||'Invalid date');
   if(r.date!==requested(c))fail('Date does not meet the request');
  }
  const date=longDate(r.date),month=date.split(' ')[0]+' '+r.date.slice(0,4);
  for(let i=0;i<4;i++){
   const nav=await frame('Read the calendar');
   const {file,box}=await crop();
   let m=(await engine.predict(file,'To select '+date+', should you click the next month arrow, or is it the current month? Answer NEXT or CURRENT.','month')).value;
   const visible=await panel.evaluate(el=>(el.querySelector('.cur-month')??el.querySelector('select').selectedOptions[0]).textContent.trim()+' '+el.querySelector('.cur-year').value);
   if(!m||(m==='CURRENT')!==(visible===month)){
    update(nav.step,(m||'Unknown')+' · check month');
    const retry=await frame('Recheck month');
    m=(await engine.predict(file,'The header reads '+visible+'. Target month: '+month+'. If they are equal answer CURRENT. If the target month is later answer NEXT. Output one word.','month')).value;
    update(retry.step,m||'Unknown');
    if((m==='CURRENT')!==(visible===month))fail('Month check failed');
   }else update(nav.step,m);
   if(m==='CURRENT')break;
   if(m!=='NEXT'||i===3)fail('Month navigation stopped');
   const a=await engine.predict(file,'Click the right arrow > in the top right corner to advance one month.');
   const pt=a.point?.map((v,j)=>Math.round(v+(j?box.y:box.x)));
   update(nav.step,'Next month',pt);
   if(!await pointClick(pt,'.flatpickr-next-month'))fail('Missed the next month arrow');
   await page.waitForTimeout(1500)
  }
  let clicked=false;
  for(const zoom of [false,true]){
   const d=await frame(zoom?'Recheck enlarged calendar':'Pick the day');
   const {file,box}=await crop();
   const a=await engine.predict(file,'Click the date button '+Number(r.date.slice(-2))+' on the '+month+' calendar.',zoom?'zoom3':'zoom');
   const pt=a.point?.map((v,j)=>Math.round(v+(j?box.y:box.x)));
   const selector='.flatpickr-day[aria-label="'+date+'"]:not(.flatpickr-disabled)';
   clicked=await pointClick(pt,selector);
   update(d.step,date+(clicked?'':' · miss blocked'),pt);
   if(clicked)break
  }
  if(!clicked)fail('Missed the date grid');
  await page.waitForTimeout(1800);
  r.selected=await page.locator('.flatpickr-day.selected').getAttribute('aria-label',{timeout:2500});
  if(r.selected!==date)fail('Wrong calendar day');
  await page.waitForSelector('.available-hour',{timeout:5500});
  let last=0;
  const slot=await selectTime(page,engine,{...c,trace:options.benchmark?trace:undefined,start:'top'},{prepared:true,read:true,emit:t=>{
   const s=t.steps.at(-1);
   if(t.steps.length>last){
    const n=r.steps.length;last++;
    copyFileSync('booking/local/calendar/'+t.id+'/'+s.frame+'.png',dir+'/'+n+'.png');
    trace.event('step',{n,title:'Find a time'});r.steps.push({n,title:'Find a time'})
   }
   if(s.action!=='reading')trace.event('slot.action',{action:s.action});
   update(r.steps.at(-1),s.action,s.point)
  }});
  r.time=slot.hit;r.target=slot.target;
  trace.event('slot.checked',{correct:slot.correct,found:!!slot.hit});
  if(slot.correct&&!slot.hit&&slot.reason==='no slot'){
   r.noMatch=true;
   await frame('No matching time');
   return r;
  }
  if(!slot.correct||!slot.hit)fail('Missed the requested time');
  async function next(selector){
   const f=await frame('Continue');
   const {point}=await engine.predict(f.path,'Click the Next button at the bottom right.');
   update(f.step,'Next',point);
   if(!await pointClick(point,selector))fail('Missed Next');
   await page.waitForTimeout(1100)
  }
  await next('#button-next-2');
  await page.waitForSelector('#first-name',{timeout:5000});
  const form=await frame('Read the form');
  const clip={x:160,y:235,width:800,height:515},formImage=dir+'/fields.png';
  await page.screenshot({path:formImage,clip});
  const v=values(c,options.profileSeed??id);
  const output=await engine.predict(formImage,'Fill the required fields of this form for '+v.first+' '+v.last+', phone '+v.phone+', '+v.email+' and notes '+v.notes+'. Return a JSON object mapping visible field labels to input values. Include notes.','fields');
  const fields=fieldMap(output.value,v);
  if(!fields)fail('Field values did not match the synthetic profile');
  const positions=(await engine.predict(formImage,gridTask,'grid')).value;
  trace.event('form.grid',{mapped:Object.keys(controls).filter(k=>validPoint(positions?.[k])).length});
  update(form.step,'Locate controls by letter');
  r.completed=[];
  for(const key of ['first','last','email','phone','notes','next']){
   const f=await frame(key==='next'?'Review':'Type '+key);
   const p=positions?.[key];
   let pt=validPoint(p)?[Math.round(clip.x+p[0]*clip.width/1000),Math.round(clip.y+p[1]*clip.height/1000)]:null;
   const selector='#'+controls[key];
   if(!await pointClick(pt,selector)){
    update(f.step,'Blocked missed click',pt);
    const retry=await frame('Retry '+key);
    pt=(await engine.predict(retry.path,'Click the '+({first:'First Name',last:'Last Name',phone:'Phone Number',notes:'Notes',email:'Email',next:'Next button'}[key])+(key==='next'?'':' input box')+'.')).point;
    update(retry.step,'Second visual prediction',pt);
    if(!await pointClick(pt,selector))fail('Missed '+key);
   }else update(f.step,'Model coordinates',pt);
   if(key==='next')break;
   if(!await page.locator(selector).evaluate(x=>x===document.activeElement))fail('Unexpected field focus');
   await page.keyboard.insertText(fields[key]);
   if(await page.inputValue(selector)!==v[key])fail('Field verification failed');
   r.completed.push(key);trace.event('field.verified',{count:r.completed.length})
  }
  await page.waitForSelector('#book-appointment-submit',{timeout:5000});
  await page.waitForTimeout(900);
  const summary=(await page.innerText('body')).toLowerCase().replace(/\s+/g,' ');
  const expected=[r.date.split('-').reverse().join('/'),r.time,v.first+' '+v.last,v.email,v.phone,'UTC'];
  if(!expected.every(item=>summary.includes(item.toLowerCase())))fail('Review mismatch');
  await frame('Ready for review');
  r.ready=true;
 }catch(e){
  eCode=e.holoCode||(e.controlled?e.message:undefined);
  r.error=e.controlled?e.message:['worker unavailable','worker exited','inference timeout'].includes(e.message)?e.message:e.name;
  if(r.steps.length)await frame('Stopped').catch(()=>{});
 }finally{
  r.ms=Math.round(performance.now()-start);
  trace.event('end',{status:r.ready?'review':r.noMatch?'no_match':'failed',fields:r.completed?.length||0,steps:r.steps.length,reason:r.error? (eCode||'journey_failed'):undefined});
  log(r.ready||r.noMatch?'verified':'failure','Holo '+engine.model+' visual journey',c.personal?{id,traceId:trace.id,privateRun:true}:{id,traceId:trace.id,caseName:c.name,chosen:r.date,selected:r.selected,time:r.time,fields:r.completed?.length,error:r.error,ms:r.ms});
  emit(r)
 }
 return r
}

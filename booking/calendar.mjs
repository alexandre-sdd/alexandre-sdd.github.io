import {createHash,randomUUID} from 'node:crypto';
import {mkdirSync} from 'node:fs';
import {log} from './log.mjs';
export const url='http://127.0.0.1:18746';
export const minutes=t=>{
 const match=/^(\d{1,2}):(\d\d)\s*(AM|PM)?$/i.exec(t);
 if(!match)throw Error('time format');
 const [,h,m,ampm]=match;
 return 60*(ampm?Number(h)%12+(/pm/i.test(ampm)?12:0):Number(h))+Number(m)
};
export const label=t=>{const m=minutes(t);return (Math.floor(m/60)%12||12)+':'+String(m%60).padStart(2,'0')+(m>=720?' PM':' AM')};
export function goal(c){
 if(c.from===c.to)return 'Select exactly '+label(c.from)+'.';
 return 'Select the '+(c.last?'last':'first')+' available start between '+label(c.from)+' and '+label(c.to)+' inclusive.';
}
export function score(c,choices){
 const valid=choices.filter(t=>minutes(t)>=minutes(c.from)&&minutes(t)<=minutes(c.to));
 return valid.at(c.last?-1:0)??null
}
// Hybrid mode compares only the times the vision model read in this viewport.
export function decideVisible(c,labels){
 const times=labels.map(minutes);
 if(times.length<2||times.some((t,i)=>i&&times[i-1]>=t))return {action:'INVALID'};
 const boundary=minutes(c.last?c.to:c.from);
 if(boundary<times[0])return {action:'UP'};
 if(boundary>times.at(-1))return {action:'DOWN'};
 const button=score(c,labels);
 if(button)return {action:'CLICK',button};
 if(minutes(c.to)>times.at(-1))return {action:'DOWN'};
 if(minutes(c.from)<times[0])return {action:'UP'};
 return {action:'NONE'}
}
export function permittedDemoRequest(method,href){
 const u=new URL(href);
 if(u.origin!==url)return false;
 if(method==='POST')return u.pathname==='/index.php/booking/get_available_hours';
 return method==='GET'&&(u.pathname==='/'||u.pathname==='/index.php/booking/get_unavailable_dates'||u.pathname.startsWith('/assets/')||u.pathname==='/favicon.ico');
}
export async function prepare(page,c){
 page.setDefaultTimeout(14000);
 await page.route('**/*',r=>{
  const req=r.request();
  const allowed=permittedDemoRequest(req.method(),req.url());
  if(c.reviewOnly&&(!allowed||req.method()==='POST'))c.trace.event('browser.request',{allowed,method:req.method()});
  return allowed?r.continue():r.abort();
 });
 await page.goto(url);
 await page.waitForSelector('.available-hour');
 await page.waitForTimeout(1900);
 if(c.day){
  const day=page.locator('.flatpickr-day:not(.flatpickr-disabled):not(.prevMonthDay):not(.nextMonthDay)');
  const idx=await day.evaluateAll((nodes,n)=>nodes.map((e,i)=>[i,new Date(e.getAttribute('aria-label')).getDay()]).filter(([,d])=>d>0&&d<6)[n]?.[0],c.day);
  if(idx===undefined)throw Error('Missing weekday');
  await day.nth(idx).click();
  await page.waitForTimeout(2200);
  await page.waitForSelector('.available-hour');
 }
 return currentPanel(page,c);
}
export async function currentPanel(page,c){
 const panel=page.locator('#available-hours');
 await panel.evaluate((el,start)=>{el.scrollIntoView({block:'center'});el.scrollTop=start==='bottom'?el.scrollHeight:0},c.start);
 await page.waitForTimeout(350);
 const box=await panel.boundingBox();
 const day=await page.locator('.flatpickr-day.selected').getAttribute('aria-label');
 const choices=await page.locator('.available-hour').allInnerTexts();
 return {box,day,choices}
}
export async function selectTime(page,engine,c,{legacy=false,read=false,prepared=false,emit=()=>{}}={}){
 const id=randomUUID(),dir='booking/local/calendar/'+id;
 mkdirSync(dir,{recursive:true});
 const {box,day,choices}=await (prepared?currentPanel(page,c):prepare(page,c));
 if(c.trace)c.trace.event('inventory',{slots:choices.length,digest:createHash('sha256').update(JSON.stringify([day,choices])).digest('hex')});
 const result={id,day,scenario:c,legacy,read,steps:[],hit:null};
 const task=goal(c),x=Math.floor(box.x+box.width/2),y=Math.floor(box.y+box.height/2);
 const start=performance.now();
 let last;
 for(let i=0;i<12;i++){
  const frame=dir+'/'+i+'.png',crop=dir+'/'+i+'-crop.png';
  await page.mouse.move(10,10);
  await page.screenshot({path:frame});
  await page.screenshot({path:crop,clip:box});
  const t={frame:i,action:'reading'};
  result.steps.push(t);emit(result);
  let p;
  if(legacy){
   if(i>=5){result.steps.pop();result.reason='limit';break}
   const a=await engine.predict(frame,task,true);
   t.action=a.action==='scroll'?'DOWN':a.action.toUpperCase();p=a.point;
  }else if(read){
   const {labels}=await engine.predict(crop,'','read');
   const {action,button}=decideVisible(c,labels);
   t.action=action;t.visible=labels;
   if(button)p=(await engine.predict(frame,'Click the '+button+' time button.')).point;
   else if(['DOWN','UP'].includes(action))p=[x,y];
  }else{
   const question=c.from===c.to?
    'Which direction is '+label(c.from)+' relative to the shown time range? Respond with one word: earlier, later, visible.':
    task+' Where is the requested window relative to the shown times? Answer earlier, later, visible or gap (window is between buttons but contains no times).';
   const decision=await engine.predict(crop,question,'direction');
   t.action=decision.action;
   if(t.action==='CLICK'){
    const a=await engine.predict(frame,c.from===c.to?'Click the '+label(c.from)+' time button.':'Click the time button. '+task);
    if(a.point)p=a.point;
   }else if(['DOWN','UP'].includes(t.action))p=[x,y];
  }
  t.point=p;t.ms=Math.round(performance.now()-start);
  emit(result);
  if(t.action==='NONE'){result.reason='no slot';break}
  if(!p){result.reason='unreadable';break}
  if(t.action==='CLICK'){
   await page.evaluate(()=>document.addEventListener('click',e=>{
    const b=e.target.closest('.available-hour');
    if(!b){e.stopImmediatePropagation();e.preventDefault()}else document.body.dataset.hit=b.innerText;
   },{capture:true,once:true}));
   await page.mouse.click(...p);
   result.hit=await page.locator('body').getAttribute('data-hit');
   result.reason=result.hit?'selected':'miss';
   break
  }
  if(last&&last!==t.action){result.reason='reversed';break}
  last=t.action;
  await page.mouse.move(...p);
  await page.mouse.wheel(0,t.action==='UP'?-200:200);
  await page.waitForTimeout(380);
  const stationary=await page.evaluate(()=>{const el=document.querySelector('#available-hours');const before=el.scrollTop;const old=el.dataset.before;el.dataset.before=before;return old===String(before)});
  if(stationary){result.reason='edge';break}
 }
 result.reason??='limit';
 result.elapsed=Math.round(performance.now()-start);
 result.target=score(c,choices);
 result.correct=result.target?result.target===result.hit&&await page.locator('.selected-hour').innerText()===result.hit:result.reason==='no slot';
 await page.screenshot({path:dir+'/end.png'});
 log(result.correct?'verified':'failure','EA calendar visual selection',c.personal?{id,privateRun:true}:{id,legacy,day,caseName:c.name,steps:result.steps.map(s=>s.action),hit:result.hit,target:result.target,reason:result.reason,elapsed:result.elapsed});
 return result;
}

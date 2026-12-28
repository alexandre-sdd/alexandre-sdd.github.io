// These are screenshots observed before each action. Captions describe the
// visible state. Outcomes come from the separate end-of-run browser checks.
const stories={
 column:{
  brief:'Find a 30-minute consultation for Ivy on Tuesday, March 9 at 10:30 AM UTC.',
  note:'The purple numbers are controls I marked for Holo. It sees a fresh screenshot after each action.',
  steps:['Monday is selected by default.','10:30 is selected on the wrong day.','Switching to Tuesday clears the time.','Tuesday at 10:30 is selected.','The contact form has five empty fields.','First name filled.','Last name filled.','Email added.','Phone added.','All five fields are ready for review.'],
  result:'Passed. The date, time and five fields matched at review. Nothing was booked.'
 },
 cards:{
  brief:'Find a planning session for Uma on Wednesday, March 10 at 9:45 AM UTC.',
  note:'I moved Notes to the first position and changed the control names. The same agent has to read the new layout.',
  steps:['The dates now wrap across two rows.','Wednesday is selected.','9:45 is selected. Details opens the form.','Notes comes first in this three-column form.','Notes filled before the contact details.','Email added in the middle column.','First name filled on the second row.','Last name filled on the first row.','Phone added. The form is complete.'],
  result:'Passed. The agent reached review with the correct slot and all five fields in their new places.'
 },
 time:{
  brief:'Find an interview for Mia on December 29 at 10:30 AM UTC in Easy!Appointments.',
  note:'Watch the time list. The requested start is below the visible options. The agent needs to scroll inside that list.',
  steps:['The calendar opens on December 28.','December 29 is selected.','10:00 is selected, half an hour early.','The agent moves on to the contact form.','First name filled.','Last name filled.','Email added.','Phone added.','The form is complete, but the time is wrong.'],
  result:'Failed. The agent reached review at 10:00 instead of 10:30. My check rejected the run. Nothing was booked.'
 }
};
export function mountShowcase(el,say){
 const dialog=el('desk'),shot=el('shot'),seek=el('seek'),play=el('play');
 const buttons=[...el('case').querySelectorAll('button')];
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let index=0,run,playing=false,timer;
 const last=()=>index===run?.frames.length-1;
 function pause(){
  clearTimeout(timer);
  playing=false;
  play.textContent=last()?'Restart':'Play';
 }
 function schedule(){
  clearTimeout(timer);
  if(playing&&!last()&&shot.complete&&shot.naturalWidth)
   timer=setTimeout(()=>show(index+1),2000);
 }
 function show(n){
  clearTimeout(timer);
  index=n;
  const story=stories[run.key],frame=run.frames[index];
  dialog.dataset.formFrame=String(run.key==='column'&&n>=4);
  const src='/assets/condorchito/'+frame.file;
  el('target').hidden=el('placeholder').hidden=true;
  shot.hidden=false;
  shot.alt=run.scenario+' · '+story.steps[n];
  el('expand').hidden=false;
  shot.src=src;
  el('expand').href=src;
  seek.value=String(n);
  el('count').textContent=(n+1)+' / '+run.frames.length;
  el('prev').disabled=n===0;
  el('next').disabled=last();
  say(story.steps[n],last()?(run.pass?'done':'rest'):'scan');
  el('outcome').hidden=!last();
  el('outcome').textContent=last()?story.result:'';
  if(last()||!playing)pause();
  else schedule();
 }
 shot.addEventListener('load',schedule);
 shot.addEventListener('error',()=>{
  pause();
  shot.hidden=el('expand').hidden=true;
  el('placeholder').textContent='Frame unavailable. Press Play to retry or choose another step.';
  el('placeholder').hidden=false;
  play.textContent='Retry';
 });
 function select(next,autoplay=true){
  pause();
  run=next;
  const story=stories[run.key];
  dialog.dataset.run=run.key;
  for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.run===run.key));
  el('brief').textContent=story.brief;
  el('source').textContent='Recorded · Holo 3.1 '+run.model.toUpperCase()+' · '+Math.round(run.elapsedMs/1000)+'s run';
  el('note').textContent=story.note;
  el('expand').hidden=false;
  seek.max=String(run.frames.length-1);
  playing=autoplay&&!reduce.matches;
  if(playing)play.textContent='Pause';
  show(0);
  for(const f of run.frames.slice(1))new Image().src='/assets/condorchito/'+f.file;
 }
 play.onclick=()=>{
  if(playing)return pause();
  playing=true;play.textContent='Pause';
  if(shot.hidden||last())show(shot.hidden?index:0);
  else schedule();
 };
 seek.oninput=()=>{pause();show(Number(seek.value))};
 el('prev').onclick=()=>{pause();show(Math.max(0,index-1))};
 el('next').onclick=()=>{pause();show(Math.min(run.frames.length-1,index+1))};
 el('expand').onclick=pause;
 document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
 reduce.addEventListener('change',()=>{if(reduce.matches)pause()});
 return {pause,start(runs,key,autoplay){
  const byKey=k=>runs.find(r=>r.key===k);
  for(const b of buttons)b.onclick=()=>select(byKey(b.dataset.run));
  select(byKey(key)||runs[0],autoplay);
 }};
}

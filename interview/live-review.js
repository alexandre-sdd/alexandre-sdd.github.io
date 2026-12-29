import {addDays,formatDate,weekdays,weeksAhead,clock,minute} from './schedule.js';

const label=day=>formatDate(day,{weekday:'short',month:'short',day:'numeric'});
const shortSlot=({date,time})=>label(date)+' · '+time;
const showTime=({date,time})=>shortSlot({date,time})+'–'+clock(minute(time)+30)+' UTC';

async function request(path,data,signal){
  const timeout=AbortSignal.timeout(70000);
  const res=await fetch('/journey/'+path,{
    method:'POST',headers:{'content-type':'application/json','x-mini-bob':'local'},
    body:JSON.stringify(data),signal:signal?AbortSignal.any([signal,timeout]):timeout
  });
  if(!res.ok)throw Error(res.status===409?'busy':'unavailable');
  return res.json();
}

// A new turn is the only way to begin a run. Re-rendering history never
// calls EventKit or starts a browser. Images and free/busy stay in memory.
export function liveView(card,body,actions,message,choose){
  const panel=document.createElement('div');
  panel.className='live-review';
  const progress=document.createElement('p');
  progress.className='live-progress';
  progress.setAttribute('role','status');
  const media=document.createElement('div');
  media.className='live-screen';
  const image=new Image(),point=document.createElement('span');
  media.append(image,point);
  panel.append(progress,media);
  card.insertBefore(panel,actions);
  function paint(){
    body.textContent=message.content;
    progress.textContent=message.progress||'';
    media.hidden=!message.frame;
    if(message.frame&&image.getAttribute('src')!==message.frame)image.src=message.frame;
    image.alt='Easy!Appointments · '+message.progress;
    point.hidden=!message.point;
    if(message.point){
      point.style.left=message.point[0]/11.2+'%';
      point.style.top=message.point[1]/8.96+'%';
    }
    actions.replaceChildren();
    for(const slot of message.options||[]){
      const button=document.createElement('button');
      button.type='button';
      button.className='live-option';
      button.textContent=shortSlot(slot)+' UTC';
      button.onclick=()=>choose(slot);
      actions.append(button);
    }
    if(message.weekChoice){
      const monday=message.slot.monday;
      const weeks=weeksAhead(), index=weeks.indexOf(monday);
      for(const delta of [-1,1]){
        if(index<0||!weeks[index+delta])continue;
        const button=document.createElement('button');
        button.type='button';
        button.className='text-button';
        button.textContent=delta<0?'Previous week':'Next week';
        button.onclick=()=>choose({monday:weeks[index+delta]});
        actions.append(button);
      }
    }
  }
  message.paint=paint;
  paint();
}

function suggestions(free,slot){
  const valid=free.filter(s=>(!slot.days.length||slot.days.includes(s.weekday))&&
    (!slot.from||(s.time>=slot.from&&s.time<=(slot.from===slot.to?slot.to:clock(minute(slot.to)-30)))));
  // One choice per day before offering other times on the same day.
  const sorted=valid.sort((a,b)=>Math.abs(minute(a.time)-600)-Math.abs(minute(b.time)-600));
  const distinct=[...new Map(sorted.slice().reverse().map(s=>[s.date,s])).values()].sort((a,b)=>a.date.localeCompare(b.date));
  return [...new Set([...distinct,...sorted])].slice(0,4);
}

export async function runLive(message,signal){
  if(signal?.aborted)return;
  const {slot}=message;
  const update=fields=>{if(signal?.aborted)return;Object.assign(message,fields);message.paint()};
  let started=false;
  try{
    if(!slot.days.length||!slot.from){
      const {slots}=await request('week',{monday:slot.monday},signal);
      const options=suggestions(slots,slot);
      const week=label(slot.monday)+' – '+label(addDays(slot.monday,4));
      update({options,weekChoice:true,progress:week+' · 30 min',
        content:options.length?'Both calendars are free at these times. Choose one to watch me fill out the demo form, or type another time.':
        'I found no matching time on both calendars. Try a different day or week.'});
      return;
    }
    const result=await request('private',{...slot,exact:slot.from===slot.to},signal);
    if(!result.key){
      const options=result.alternatives||[];
      update({options,weekChoice:true,progress:'Google + iCloud checked · Browser not started',
        content:options.length?'That time isn’t free on both calendars. These alternatives are open.':'No matching availability this week. Try another week.'});
      return;
    }
    started=true;
    const date=addDays(slot.monday,weekdays.indexOf(result.weekday));
    const selected=showTime({date,time:result.time});
    message.slot={monday:slot.monday,days:[result.weekday],from:result.time,to:result.time};
    update({content:selected+' · Free on Google and iCloud.',progress:'Opening Easy!Appointments…'});
    const deadline=Date.now()+12*60000;
    let step=-1;
    while(!signal?.aborted && Date.now()<deadline){
      const r=await request('progress',{key:result.key,step},signal);
      const fields={point:r.point};
      if(r.frame){fields.frame=r.frame;step=r.step}
      if(r.title)fields.progress='Holo 4B · Step '+(r.step+1)+' · '+r.title;
      if(r.done){
        fields.finished=true;
        fields.progress=r.ready?'Review reached · '+r.fields+'/5 fields · Nothing booked':
          r.noMatch?'The demo calendar has no matching time. Nothing booked.':
          'Stopped at '+(r.title||'browser startup')+'. Nothing booked.';
      }
      update(fields);
      if(r.done)return;
      await new Promise(resolve=>setTimeout(resolve,450));
    }
    throw Error('timeout');
  }catch(e){
    if(signal?.aborted)return;
    update({content:e.message==='busy'?'Another run is in progress. Try again shortly.':
      started?'I lost the browser connection. Booking is disabled.':
      'I couldn’t verify both calendars. Navigation stopped.',progress:'Nothing booked.'});
  }
}

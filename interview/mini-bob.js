import {weekdays,addDays,weeksAhead} from './schedule.js';
import {mountShowcase} from './showcase.js';
import {get} from './journey-client.js';
const bobPrefix=/^(?:(?:hey|call|ask|invoke|appelle|demande à)\s+)?@?(?:(?:mini[- ]?)?bob|Condorchito)\b[,!:.?\s-]*(?:to\s+)?/i;
export function addressedToBob(text) {
  return text.replace(bobPrefix, '').trim();
}
export function bobCommand(text) {
  if(!bobPrefix.test(text))return null;
  const command=addressedToBob(text);
  if(!command)return 'open';
  if(/^(?:open |show me |try )?(?:the )?simulator[.!?]?$/i.test(command))return 'demo';
  if(/^(?:check|open|show)(?: me)?(?: my)? (?:calendars?|availability)\b/i.test(command))return 'live';
  return schedulingIntent(text);
}
export function schedulingIntent(text) {
  const request = addressedToBob(text).toLowerCase();
  if (/^(?:show me |watch |play )?(?:the )?(?:booking|scheduling|holo) (?:demo|replay)$/.test(request)) return 'replay';
  if (/^(?:(?:can|could|would) you |please )?(?:book|schedule|find|arrange|set up) (?:me )?(?:(?:a|an|the|my) )?(?:demo |interview )?(?:interview|meeting|appointment|slot|time)\b/.test(request) ||
      /^(?:prends?|trouve|réserve|planifie|programme)(?:-moi)? (?:un |le )?(?:rdv|rendez-vous|entretien|créneau)\b/.test(request)) return 'live';
  return null;
}

export function preferences(request, weeks) {
  const match=request.match(/\b\d{4}-\d{2}-\d{2}\b/);
  const monday=match?weeks.find(w=>w<=match[0]&&addDays(w,6)>=match[0]):undefined;
  const french=['lundi','mardi','mercredi','jeudi','vendredi'];
  let days=weekdays.filter((day,i)=>new RegExp('\\b('+day+'|'+french[i]+')\\b','i').test(request));
  if(monday&&!days.length&&!/week of|semaine du/i.test(request)){
    days=weekdays.filter((_,i)=>addDays(monday,i)===match[0]);
  }
  const times=[...request.matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g)].map(([,h,m])=>h.padStart(2,'0')+':'+m);
  return {monday,days,from:times[0],to:times[1]||times[0]};
}


// Public handoff has two destinations, static recordings and the in-browser lab.
export function mountBob() {
  const el=key=>document.getElementById('bob-'+key);
  const dialog=el('desk'), trigger=document.querySelector('.bob-open');
  const guide=dialog.querySelector('.bob-guide .bob-sprite');
  const player=mountShowcase(el,(message,pose)=>{
    el('caption').textContent=message;
    guide.dataset.pose=pose;
  });
  const controls=dialog.querySelector('.bob-transport');
  controls.hidden=true;
  let returnPoint, loading;
  function openLab(question){
    const target=new URL(el('lab').href);
    if(question){
      // Only parsed scheduling fields enter the fragment, never the chat text.
      const {monday,days,from,to}=preferences(question,weeksAhead());
      const fields=new URLSearchParams();
      if(monday)fields.set('week',monday);
      if(days.length)fields.set('days',days.join(','));
      if(from){fields.set('from',from);fields.set('to',to)}
      if(fields.size)target.hash='sandbox?'+fields;
    }
    location.assign(target);
  }

  async function open(intent,question,key) {
    if(intent==='live'||intent==='demo')return openLab(question);
    if(!dialog.open){
      returnPoint={element:document.activeElement,top:window.scrollY};
      dialog.dataset.view='replay';
      dialog.dataset.edit='false';
      dialog.showModal();
    }
    dialog.scrollTop=0;
    try{
      loading??=get('/assets/condorchito/runs.json');
      const runs=await loading;
      if(!dialog.open)return;
      if(!Array.isArray(runs)||runs.length!==3)throw Error('Missing recordings');
      controls.hidden=el('case').hidden=el('brief').hidden=false;
      player.start(runs,key);
    }catch{
      loading=null;
      el('placeholder').textContent='Could not load the recording. Close and reopen to retry.';
    }
  }
  el('close').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{
    player.pause();
    const point=returnPoint;
    if(!point||dialog.open)return;
    const target=point.element?.getClientRects().length?point.element:trigger;
    target.focus({preventScroll:true});
    window.scrollTo({top:point.top,behavior:'instant'});
  });
  trigger.hidden=false;
  trigger.onclick=()=>open();
  const deepLink=location.hash.match(/^#watch-(column|cards|time)$/);
  if(deepLink){
    history.replaceState(history.state,'',location.pathname+location.search);
    void open('replay',undefined,deepLink[1]);
  }
  return {open};
}

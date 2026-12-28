import {weekdays,addDays} from './schedule.js';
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


export function labLink(slot) {
  const fields=new URLSearchParams();
  if(slot?.monday)fields.set('week',slot.monday);
  if(slot?.days?.length)fields.set('days',slot.days.join(','));
  if(slot?.from){fields.set('from',slot.from);fields.set('to',slot.to)}
  return '/booking/journey.html#sandbox'+(fields.size?'?'+fields:'');
}

// Keep one set of transport controls, one timer and one current frame.
// The full viewer borrows the player from the active conversation turn.
export function mountBob() {
  const el=key=>document.getElementById('bob-'+key);
  const dialog=el('desk'), trigger=document.querySelector('.bob-open');
  const guide=dialog.querySelector('.bob-guide .bob-sprite');
  const stage=dialog.querySelector('.bob-stage');
  const parts=[stage,el('caption'),el('outcome')].map(node=>{
    const marker=document.createComment('replay');
    node.before(marker);
    return {node,marker};
  });
  const controls=dialog.querySelector('.bob-transport');
  let active=null,loading,returnPoint;
  const player=mountShowcase(el,(message,pose)=>{
    el('caption').textContent=message;
    guide.dataset.pose=pose;
    if(active){
      active.dataset.run=dialog.dataset.run;
      active.dataset.formFrame=dialog.dataset.formFrame;
      active.querySelector('.bob-sprite').dataset.pose=pose;
    }
  });
  function place(inline){
    for(const {node,marker} of parts){
      if(inline)inline.querySelector('.bob-media').append(node);
      else marker.after(node);
    }
  }
  function detach(){
    if(!active)return;
    player.pause();
    place(null);
    if(active)active.classList.remove('playing-here');
    active=null;
  }
  async function load(key,autoplay){
    const owner=active;
    controls.hidden=true;
    try{
      loading??=get('/assets/condorchito/runs.json');
      const runs=await loading;
      if(owner!==active||(!active&&!dialog.open))return;
      if(!Array.isArray(runs)||runs.length!==3)throw Error('Missing recordings');
      controls.hidden=el('case').hidden=el('brief').hidden=false;
      player.start(runs,key,autoplay);
    }catch{
      loading=null;
      el('shot').hidden=true;
      el('placeholder').hidden=false;
      el('placeholder').textContent='Recording unavailable. Try opening the replay again.';
    }
  }
  function inline(host,key,autoplay=true){
    detach();
    active=host;
    active.dataset.original=key||"column";
    active.classList.add('playing-here');
    place(active);
    void load(key,autoplay);
  }
  function expand(key){
    returnPoint={element:document.activeElement,top:window.scrollY,thread:document.getElementById('thread-scroll').scrollTop};
    place(null);
    dialog.dataset.view='replay';
    dialog.dataset.edit='false';
    dialog.showModal();
    dialog.scrollTop=0;
    if(!active||!loading)void load(key,true);
  }
  el('close').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{
    player.pause();
    if(dialog.open)return;
    place(active);
    if(active && dialog.dataset.run!==active.dataset.original)void load(active.dataset.original,false);
    const point=returnPoint;
    if(!point)return;
    const target=point.element?.getClientRects().length?point.element:trigger;
    target.focus({preventScroll:true});
    document.getElementById('thread-scroll').scrollTop=point.thread;
    window.scrollTo({top:point.top,behavior:'instant'});
  });
  trigger.hidden=false;
  const deepLink=location.hash.match(/^#watch-(column|cards|time)$/);
  if(deepLink){
    history.replaceState(history.state,'',location.pathname+location.search);
    expand(deepLink[1]);
  }
  return {inline,expand,detach,pause:player.pause};
}

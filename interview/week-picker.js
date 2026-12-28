import {weekdays,addDays,formatDate,timeError} from './schedule.js';

// The lab and private dialog share inputs only. Each caller owns its submit
// handler, permissions, and result. No calendar data lives in this component.
export function mountWeek(fieldset,{weeks,profiles=[],prefix='',onEdit=()=>{}}){
  const id=name=>prefix+name;
  const get=name=>fieldset.querySelector('#'+id(name));
  const select=(name,label,options)=>`<label>${label}<select id="${id(name)}">${options.map(o=>'<option>'+o+'</option>').join('')}</select></label>`;
  fieldset.classList.add('scheduler');
  fieldset.innerHTML=`
    <legend class="sr-only">Choose meeting times</legend>
    <div class="week-nav">
      <button type="button" aria-label="Previous week" id="${id('earlier')}">‹</button>
      <select aria-label="Week" id="${id('week')}"></select>
      <button type="button" aria-label="Next week" id="${id('later')}">›</button>
    </div>
    <div class="week-days" id="${id('days')}" role="group" aria-label="Choose one or more weekdays">
      ${weekdays.map(d=>`<label><input type="checkbox" value="${d}" ${['Tuesday','Thursday'].includes(d)?'checked':''}><span>${d.slice(0,3)}<b></b></span></label>`).join('')}
    </div>
    <div class="time-head"><strong>30 minutes · UTC</strong><label><input type="checkbox" id="${id('exact')}"> Exact start</label></div>
    <div class="time-row">
      <label>Start at or after<input type="time" required value="10:00" id="${id('from')}"></label>
      <label>Finish by<input type="time" required value="14:00" id="${id('to')}"></label>
    </div>
    <details class="week-extra"><summary>Advanced settings</summary>
      <div class="time-row">
       ${select('prefer','When several days fit',['First selected day','Last selected day'])}
       ${select('order','When several times fit',['First open slot','Last open slot'])}
      </div>
      ${select('profile','Demo profile',[])}
    </details>`;
  const week=get('week'),from=get('from'),to=get('to'),exact=get('exact');
  if(!profiles.length)get('profile').parentElement.hidden=true;
  const boxes=[...get('days').querySelectorAll('input')];
  for(const date of weeks){
    const friday=addDays(date,4);
    const short=d=>formatDate(d,{month:'short',day:'numeric'});
    const range=short(date)+' – '+short(friday);
    week.add(new Option(range+', '+friday.slice(0,4),date));
  }
  for(const profile of profiles)get('profile').add(new Option(profile));
  function paint(){
    const monday=week.value;
    get('earlier').disabled=week.selectedIndex<=0;
    get('later').disabled=week.selectedIndex===weeks.length-1;
    boxes.forEach((box,i)=>{
      const date=monday&&addDays(monday,i);
      box.disabled=!date;
      box.setAttribute('aria-label',date?formatDate(date,{weekday:'long',month:'long',day:'numeric'}):weekdays[i]);
      box.parentElement.querySelector('b').textContent=date?Number(date.slice(-2)):'–';
    });
    to.disabled=exact.checked;
    to.parentElement.hidden=exact.checked;
    from.parentElement.firstChild.textContent=exact.checked?'Start at':'Start at or after';
  }
  function change(){paint();onEdit()}
  fieldset.addEventListener('change',change);
  for(const [name,delta] of [['earlier',-1],['later',1]]){
    get(name).onclick=()=>{week.selectedIndex+=delta;change();if(get(name).disabled)week.focus()};
  }
  function set({monday,days,from:start,to:end,exact:one=false}){
    if(monday!==undefined)week.value=monday;
    if(days)boxes.forEach(box=>box.checked=days.includes(box.value));
    if(start!==undefined)from.value=start;
    if(end!==undefined)to.value=end;
    exact.checked=one;
    paint();
  }
  function read(){
    const request={monday:week.value,days:boxes.filter(box=>box.checked).map(box=>box.value),
      exact:exact.checked,from:from.value,to:exact.checked?from.value:to.value,
      profile:get('profile').selectedIndex,lastDay:get('prefer').selectedIndex===1,last:get('order').selectedIndex===1};
    const error=!request.monday?'Choose a week.':!request.days.length?'Choose at least one weekday.':timeError(request);
    return {request,error};
  }
  paint();
  return {set,read,paint};
}

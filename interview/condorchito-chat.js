import {addressedToBob,bobCommand,preferences,schedulingIntent} from './mini-bob.js';
import {weeksAhead,timeError,formatDate,addDays,weekdays} from './schedule.js';
import {simulate} from './simulation.js';

const recordings={
  column:'I built Condorchito to use a booking page one click at a time. Watch it switch to Tuesday and find Ivy a 10:30 slot.',
  cards:'I moved the notes field to the top and rearranged the form. Here’s how Condorchito handled the new layout.',
  time:'I asked for 10:30. Condorchito picked 10:00 and filled out the whole form anyway. My check caught the mismatch at review.'
};

const timeWord=/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b/gi;
function normalizeTimes(text){
  return text.replace(timeWord,(_,hours,minutes,suffix)=>
    String(Number(hours)%12+(suffix.toLowerCase()==='pm'?12:0)).padStart(2,'0')+':'+(minutes||'00'));
}

const meeting=/^(?:(?:can|could|may) (?:we|i) (?:meet|chat|talk|speak|schedule|set up|book|arrange|find a time)|(?:are you|is (?:he|alexandre)) (?:free|available) (?:to (?:meet|chat|talk)|for (?:a |an )?(?:call|interview|meeting)|on|next|monday|tuesday|wednesday|thursday|friday)|(?:i['’]d like to |i want to |let['’]s |can you |could you )?(?:book|schedule|set up|arrange) (?:an? )?(?:interview|meeting|call|chat|appointment)|(?:i['’]d like to |let['’]s )meet|try (?:a |another )?time)\b/i;
const timeReply=/^(?:(?:what about|how about|instead|try|make it|and|can we do|let['’]s do|move it to) )?(?:(?:next|this|on|at|from|between|after|before) )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|lundi|mardi|mercredi|jeudi|vendredi|tomorrow|today|\d{4}-\d\d-\d\d|\d{1,2}:\d\d)\b/i;

// Only scheduling fields survive between consecutive demo turns. Chat text
// is never copied into a link or forwarded to the interview model.
function propose(text,prior,today){
  const weeks=weeksAhead(today);
  const fields=preferences(text,weeks);
  const previous=prior?.slot;
  const date=text.match(/\b\d{4}-\d\d-\d\d\b/)?.[0];
  const result={handoff:'demo'};
  if(/\b(?:est|edt|et|pst|pdt|pt|cet|cest|new york|paris|local time)\b/i.test(text.replace(/lundi et|mardi et|mercredi et|jeudi et|vendredi et/gi,''))){
    return {...result,content:'The demo uses UTC. Which weekday and time in UTC should I try?'};
  }
  if((date&&(!fields.monday||!weekdays.some((_,i)=>addDays(fields.monday,i)===date)))||
     /\b(?:saturday|sunday|weekend|today|tomorrow|this week|this (?:monday|tuesday|wednesday|thursday|friday))\b/i.test(text)){
    return {...result,content:'The demo covers weekdays for eight weeks starting next Monday. Which day should I try?'};
  }
  const slot={
    monday:fields.monday||previous?.monday||weeks[0],
    days:fields.days.length?fields.days:previous?.days||[],
    from:fields.from||previous?.from,
    to:fields.to||previous?.to
  };
  if(/\b(?:after|before|morning|afternoon|evening|noon)\b/i.test(text) ||
     (text.match(/\d{1,2}:\d\d/g)||[]).length>2 ||
     (!fields.from&&/\b(?:at|from|between)\s+\d/i.test(text))) {
    slot.from=slot.to=undefined;
  }
  result.slot=slot;
  if(!slot.days.length||!slot.from){
    const missing=!slot.days.length&&!slot.from?'Which weekday and time should I try? For example, “Tuesday at 2 pm UTC”.':
      !slot.days.length?'Which weekday should I try?':'What time on '+slot.days.join(' or ')+'? Try “2 pm” or “14:00 to 16:00” UTC.';
    return {...result,content:'I can try a 30-minute slot. '+missing};
  }
  const exact=slot.from===slot.to;
  const error=timeError({...slot,exact});
  if(error)return {...result,content:error+' What other time should I try?'};
  const match=simulate({...slot,exact});
  const day=formatDate(match.date,{weekday:'long',month:'short',day:'numeric',year:'numeric'});
  if(!match.start)return {...result,content:'That doesn’t fit the demo hours. Try a start between 09:00 and 17:30 UTC, every 15 minutes.'};
  const proposal=day+' · '+match.start+'–'+match.finish+' UTC';
  return {...result,proposal,content:'This fits the demo calendar. Want to try another time? You can also email Alexandre to check his availability.'};
}

export function conversationTurn(input,prior,today=new Date()){
  const text=normalizeTimes(addressedToBob(input)).replace(/[?.!]+$/,'').trim();
  const command=bobCommand(input);
  const named=/\b(?:condorchito|mini[- ]?bob)\b/i.test(input);
  const intent=schedulingIntent(text);
  if(!named&&/\b(?:zeit|tiffany|chanel|tomorrow you|forvia)\b/i.test(text))return null;
  if(command==='live'||command==='demo'||intent==='live'||meeting.test(text)||
    ((prior?.handoff||named)&&timeReply.test(text))){
    return propose(text,prior,today);
  }
  const context=named||prior?.handoff;
  if(context && /^(?:how did you build (?:it|that|this|condorchito)|how (?:does|did) (?:it|that|this|condorchito) work|what model (?:did you|does it) use)$/i.test(text)){
    return {handoff:'about',content:'I give Holo a screenshot with numbered controls. It chooses one action, then Playwright takes a fresh screenshot. At review I compare the date, time and five fields with the request. That last check caught a wrong time even though the form looked complete.'};
  }
  if(prior?.run==='time' && /^(?:why|why did (?:it|that|he) fail|what (?:happened|went wrong))$/i.test(text)){
    return {handoff:'about',content:'The 10:30 slot was below the visible list. Holo selected 10:00 instead of scrolling. I checked the selected time against the request before confirmation, so the run failed safely.'};
  }
  const failure=/^(?:(?:show|play|watch|see|what|why|where|can|did|and|how|was|the)\b.*)?\b(?:failed|failure|miss(?:ed)?|wrong|35b|mistake|fail)\b/i.test(text);
  const another=/\b(?:new layout|another (?:one|layout|example|run)|different (?:layout|form)|cards)\b/i.test(text);
  if(command==='open'||intent==='replay'||named||/^show me (?:your |the )?(?:browser|computer use|booking) agent$/i.test(text)||
      (context&&(failure||another||/^(?:watch|show me|play|replay|try it)(?: (?:it|the replay|a replay|in action|again))?$/i.test(text)))){
    const run=failure?'time':another?'cards':'column';
    return {handoff:'replay',run,content:recordings[run]};
  }
  return null;
}

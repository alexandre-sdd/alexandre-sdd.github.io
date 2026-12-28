import {addressedToBob,bobCommand,preferences,schedulingIntent} from './mini-bob.js';
import {weeksAhead,timeError,formatDate,addDays,weekdays} from './schedule.js';
import {simulate} from './simulation.js';

const recordings={
  column:'I asked Condorchito to find Ivy a Tuesday appointment at 10:30. The page opens on Monday.',
  cards:'I moved the notes field to the top and rearranged the form. Here’s how Condorchito handled the new layout.',
  time:'I asked for 10:30. Condorchito picked 10:00 and filled out the whole form anyway. My check caught the mismatch at review.'
};

const timeWord=/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b/gi;
function normalizeTimes(text){
  return text.replace(timeWord,(_,hours,minutes,suffix)=>
    String(Number(hours)%12+(suffix.toLowerCase()==='pm'?12:0)).padStart(2,'0')+':'+(minutes||'00'));
}

function asksForMeeting(text){
  if(/\b(?:talk|chat|speak) about\b/i.test(text))return false;
  return [
    /^(?:can|could|may) (?:we|i) (?:meet|chat|talk|speak|schedule|set up|book|arrange|find a time)\b/i,
    /^(?:are you|is (?:he|alexandre)) (?:free|available) (?:to (?:meet|chat|talk)|for (?:a |an )?(?:call|interview|meeting)|on|next|monday|tuesday|wednesday|thursday|friday)\b/i,
    /^(?:i['’]d like to |i want to |let['’]s |can you |could you )?(?:book|schedule|set up|arrange) (?:an? )?(?:interview|meeting|call|chat|appointment)\b/i,
    /^(?:(?:i['’]d like to |i want to |let['’]s )(?:meet|interview (?:you|alexandre))|try (?:a |another )?time)\b/i
  ].some(pattern=>pattern.test(text));
}
const timeReply=/^(?:(?:what about|how about|instead|try|make it|and|can we do|let['’]s do|move it to) )?(?:(?:next|this|on|at|from|between|after|before) )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|lundi|mardi|mercredi|jeudi|vendredi|tomorrow|today|\d{4}-\d\d-\d\d|\d{1,2}:\d\d)\b/i;

// Only scheduling fields survive between consecutive demo turns. Chat text
// is never copied into a link or forwarded to the interview model.
function propose(text,prior,today,live){
  const weeks=weeksAhead(today);
  const fields=preferences(text,weeks);
  const previous=weeks.includes(prior?.slot?.monday)?prior.slot:null;
  const date=text.match(/\b\d{4}-\d\d-\d\d\b/)?.[0];
  const result={handoff:live?'live':'demo'};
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
  const times=text.match(/\b\d{1,2}:\d\d\b/g)||[];
  if(/\b(?:after|before|morning|afternoon|evening|noon)\b/i.test(text) ||
     times.length>2 || times.some(t=>!/^([01]?\d|2[0-3]):[0-5]\d$/.test(t)) ||
     (times.length===1 && /\b(?:between|from)\b|\d\s*[-–]\s*\d{1,2}:/i.test(text)) ||
     (!fields.from&&/\b(?:at|from|between)\s+\d/i.test(text))) {
    slot.from=slot.to=undefined;
  }
  result.slot=slot;
  if(live){
    if(slot.from){
      const error=timeError({...slot,exact:slot.from===slot.to});
      if(error||slot.from<'09:00'||slot.from>'17:30'||slot.to>'18:00'){
        return {...result,content:error||'Try a 30-minute slot between 09:00 and 18:00 UTC.'};
      }
    }
    return {...result,check:true,content:'Checking Google and iCloud on this Mac…'};
  }
  if(!slot.days.length||!slot.from){
    const missing=!slot.days.length&&!slot.from?'Which weekday and time should I try? For example, “Tuesday at 2 pm UTC”.':
      !slot.days.length?'Which weekday should I try?':'What time on '+slot.days.join(' or ')+'? Try “2 pm” or “14:00 to 16:00” UTC.';
    return {...result,content:previous?missing:'I can try a 30-minute slot. '+missing};
  }
  const exact=slot.from===slot.to;
  const error=timeError({...slot,exact});
  if(error)return {...result,content:error+' What other time should I try?'};
  const match=simulate({...slot,exact});
  const day=formatDate(match.date,{weekday:'long',month:'short',day:'numeric',year:'numeric'});
  if(!match.start)return {...result,content:'That doesn’t fit the demo hours. Try a start between 09:00 and 17:30 UTC, every 15 minutes.'};
  const proposal=day+' · '+match.start+'–'+match.finish+' UTC';
  let content='This fits the demo calendar. Alexandre can confirm his availability by email.';
  if(prior?.proposal){
    if(prior.proposal===proposal)content='That gives us the same slot.';
    else if(previous?.from===slot.from&&previous?.to===slot.to)content='I kept the same time. It fits on '+match.day+' too.';
    else content='That works for a 30-minute slot on the demo calendar.';
  }
  return {...result,proposal,content};
}

export function conversationTurn(input,prior,today=new Date(),live=false){
  const text=normalizeTimes(addressedToBob(input)).replace(/[?.!]+$/,'').trim();
  const command=bobCommand(input);
  const named=/\b(?:condorchito|mini[- ]?bob)\b/i.test(input);
  const intent=schedulingIntent(text);
  if(live){
    if(command==='open'||/^(?:check|show|open)(?: me)?(?: my)? (?:calendars?|availability)$/i.test(text)){
      return propose('',null,today,true);
    }
    if(prior?.handoff==='live' && /^(?:yes|ok|great|sounds good|go ahead|(?:please )?(?:confirm|send|book)(?: it| that| the meeting)?)$/i.test(text)){
      return {handoff:'live',slot:prior.slot,content:'This preview stops at review. I can check another time, but I can’t book or send anything.'};
    }
  }
  if(!named&&/\b(?:zeit|tiffany|chanel|tomorrow you|forvia)\b/i.test(text))return null;
  if(prior?.proposal&&/^(?:yes|ok|great|sounds good|go ahead|(?:please )?(?:confirm|send|book)(?: it| that| the meeting)?)$/i.test(text)){
    return {handoff:'demo',slot:prior.slot,proposal:prior.proposal,content:'Nothing has been booked. Open the email draft to ask Alexandre to confirm this time.'};
  }
  if(command==='live'||command==='demo'||intent==='live'||asksForMeeting(text)||
    ((prior?.handoff||named)&&timeReply.test(text))){
    return propose(text,prior,today,live&&command!=='demo');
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
  const wantsAgent=/^(?:show me|can i see|can you show me|do you have|have you built) (?:your |the |a |an |any )?(?:browser |computer[- ]use |booking |ai )?agents?(?: in action| demo)?$/i.test(text);
  if(command==='open'||intent==='replay'||named||wantsAgent||
      (context&&(failure||another||/^(?:watch|show me|play|replay|try it)(?: (?:it|the replay|a replay|in action|again))?$/i.test(text)))){
    const run=failure?'time':another?'cards':'column';
    return {handoff:'replay',run,content:recordings[run]};
  }
  return null;
}

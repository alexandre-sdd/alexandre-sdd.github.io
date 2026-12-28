import {addressedToBob,bobCommand,preferences,schedulingIntent} from './mini-bob.js';
import {weeksAhead,timeError,addDays,weekdays} from './schedule.js';
import {privateInput} from './privacy.js';

const recordings={
  column:'This recording shows Condorchito looking for a Tuesday appointment at 10:30. The page opens on Monday.',
  cards:'This recording shows how Condorchito handled a rearranged form with the notes field at the top.',
  time:'In this recording Condorchito selected 10:00 instead of 10:30. Review caught the mismatch before submission.'
};
export const privateMode=message=>['live','private'].includes(message?.handoff);
const timeWord=/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b/gi;
function normalizeTimes(text){
  return text.replace(timeWord,(_,hours,minutes,suffix)=>
    String(Number(hours)%12+(suffix.toLowerCase()==='pm'?12:0)).padStart(2,'0')+':'+(minutes||'00'));
}

function asksForMeeting(text){
  // Require a direct invitation or an explicit meeting object. In particular,
  // “meet” and “talk” can also introduce ordinary interview questions.
  return [
    /^(?:can|could|may) (?:we|i) (?:meet|chat|talk|speak)(?:$| (?:on|at|next|this|tomorrow|today|in person|for (?:a |an )?(?:call|interview|meeting))\b)/i,
    /^(?:are you|is (?:he|alexandre)) (?:free|available) (?:to (?:meet|chat|talk)(?:$| (?:on|at|next|this|tomorrow|today)\b)|for (?:a |an )?(?:call|interview|meeting)\b)/i,
    /^(?:i['’]d like to |i want to |let['’]s |can you |could you )?(?:book|schedule|set up|arrange) (?:an? )?(?:interview|meeting|call|chat|appointment)\b/i,
    /^(?:i['’]d like to |i want to |let['’]s )(?:meet|interview (?:you|alexandre))(?:$| (?:on|at|next|this|tomorrow|today)\b)/i
  ].some(pattern=>pattern.test(text));
}
const timeReply=/^(?:(?:what about|how about|instead|try|make it|and|can we do|let['’]s do|move it to) )?(?:(?:next|this|on|at|from|between|after|before) )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|lundi|mardi|mercredi|jeudi|vendredi|tomorrow|today|\d{4}-\d\d-\d\d|\d{1,2}:\d\d)\b/i;

// Only the loopback private review invokes this path. It receives structured
// weekday and time fields. The user's text stays in the browser.
function propose(text,prior,today){
  const weeks=weeksAhead(today);
  const fields=preferences(text,weeks);
  const previous=weeks.includes(prior?.slot?.monday)?prior.slot:null;
  const date=text.match(/\b\d{4}-\d\d-\d\d\b/)?.[0];
  const result={handoff:'live'};
  if(/\b(?:est|edt|et|pst|pdt|pt|cet|cest|new york|paris|local time)\b/i.test(text.replace(/lundi et|mardi et|mercredi et|jeudi et|vendredi et/gi,''))){
    return {...result,content:'The local check uses UTC. Which weekday and time in UTC should I try?'};
  }
  if((date&&(!fields.monday||!weekdays.some((_,i)=>addDays(fields.monday,i)===date)))||
     /\b(?:saturday|sunday|weekend|today|tomorrow|this week|this (?:monday|tuesday|wednesday|thursday|friday))\b/i.test(text)){
    return {...result,content:'I can check weekdays for eight weeks starting next Monday. Which day should I try?'};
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
     (times.length===1 && /\bbetween\b|\d\s*[-–]\s*\d{1,2}:/i.test(text)) ||
     (!fields.from&&/\b(?:at|from|between)\s+\d/i.test(text))) {
    return {...result,content:'Which weekday and time should I check? Use a time like 14:00 UTC.'};
  }
  if(slot.from){
    const error=timeError({...slot,exact:slot.from===slot.to});
    if(error||slot.from<'09:00'||slot.from>'17:30'||slot.to>'18:00'){
      return {...result,content:error||'Try a 30-minute slot between 09:00 and 18:00 UTC.'};
    }
  }
  return {...result,slot,check:true,content:'Checking Google and iCloud on this Mac…'};
}

export function conversationTurn(input,prior,today=new Date(),live=false){
  const text=normalizeTimes(addressedToBob(input)).replace(/[?.!]+$/,'').trim();
  const command=bobCommand(input);
  const intent=schedulingIntent(text);
  const explicitCheck=/^(?:check|show|open)(?: me)?(?: my)? (?:calendars?|availability)$/i.test(text);
  const invitation=intent==='live'||asksForMeeting(text);
  const slot=/\b(?:monday|tuesday|wednesday|thursday|friday|lundi|mardi|mercredi|jeudi|vendredi|\d{4}-\d\d-\d\d|\d{1,2}:\d\d)\b/i.test(text);
  // A scheduling hint protects free text but does not authorize a read.
  // Outside an active review require an explicit command or a whole
  // invitation with a specific time, never an incidental weekday.
  const appointment=/^(?:can|could|may) we meet (?:on )?(?:next )?(?:monday|tuesday|wednesday|thursday|friday|\d{4}-\d\d-\d\d) (?:at )?\d{1,2}:\d\d(?: UTC)?$/i;
  const refining=prior?.handoff==='live' && (timeReply.test(text)||(invitation&&slot));
  if(live&&(explicitCheck||appointment.test(text)||refining)){
    return propose(text,prior,today);
  }
  // Unknown text in a private sequence cannot escape via a demo command,
  // follow-up, or model request. Returning requires a separate UI action.
  if(privateMode(prior)||explicitCheck||invitation||command==='live'||privateInput(input)){
    return {
      handoff:live?'live':'private',
      ...(live&&prior?.slot?{slot:prior.slot}:{}),
      content:live
        ?'Calendar details stay on this Mac. Nothing has been booked. Enter a weekday and time in UTC or return to the interview.'
        :'This page only plays recordings. I can’t check calendars or book a meeting. You can contact Alexandre directly.'
    };
  }
  if(command==='demo')return {handoff:'lab',content:'Use the separate lab to try a simulated calendar.'};
  const replay=prior?.handoff==='replay'?prior.run:prior?.replay;
  const agent=/\b(?:condorchito|mini[- ]?bob|browser agent|booking demo)\b/i.test(input);
  const context=agent||replay||prior?.offerReplay;
  if(context&&/^(?:is|was|are|were) (?:that|this|it|the (?:demo|recording|replay)|condorchito) (?:a )?(?:live|recorded|recording|real time|running now)(?: (?:right now|on this page))?$/i.test(text)){
    return {handoff:'about',replay,content:live
      ? 'The replay uses saved screenshots. Choose “Check my calendars” to start a local read-only review.'
      : 'This page plays recorded screenshots. It has no access to personal calendars.'};
  }
  // Playback only. Explanations of a run or questions about its results
  // are substantive requests, even if they contain the agent's name.
  const playback=/^(?:(?:please|can you|could you|let me|can i|could i|i want to|i['’]d like to) )?(?:show(?: me)?|play|watch|replay|see|try) (?:a |an |the |your |another |different )*(?:failed |missed |new |different |successful )?(?:condorchito |browser agent |booking |scheduling |holo |cards |column )?(?:condorchito|browser agent|booking demo|recording|demo|replay|layout|run|time|it)(?: (?:in action|again))?$/i.test(input.replace(/[?.!]+$/,'').trim());
  if(command==='open'||intent==='replay'||(playback&&context)){
    const run=/\b(?:failed|missed|wrong)\b/i.test(input)?'time':/\b(?:new|another|different|cards)\b/i.test(input)?'cards':'column';
    return {handoff:'replay',run,content:recordings[run]};
  }
  return null;
}

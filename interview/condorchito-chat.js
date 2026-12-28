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
  if(prior?.handoff==='live' && /\b(?:\d{4}-\d\d-\d\d|\d{1,2}:\d\d|that slot|those times|my appointments?)\b/i.test(text)){
    return {handoff:'live',content:'I keep calendar details on this Mac. Give me a weekday and time in UTC to check another slot.'};
  }
  const context=named||prior?.handoff;
  const replay=prior?.run||prior?.replay;
  const about=content=>({handoff:'about',content,replay});
  const agent=/\b(?:browser agents?|computer[- ]use agents?|holo|condorchito|mini[- ]?bob)\b/i.test(input);
  const wantsPlayback=/\b(?:show|play|watch|replay|see)\b/i.test(text);
  // Questions about calendar metadata are never scheduling commands or
  // interview prompts. The helper uses intervals locally, not event labels.
  if(/\b(?:event|appointment|meeting|calendar)\b.{0,32}\b(?:titles?|names?|details?|caused|conflict|attendees|private|metadata)\b|\b(?:titles?|names?|details?|attendees|what|which)\b.{0,24}\b(?:of the event|event (?:was|is|blocked))\b/i.test(text)){
    return about(live?'I can’t tell you the event name. This Mac checks busy intervals locally. Railway gets neither event titles nor availability results. The local browser agent gets a selected time for the demo.':'The public demo has no access to calendar events or their titles. It uses recorded screenshots and simulated times.');
  }
  // Distinguish an engineering discussion from a request to act. A failure
  // can be discussed across several turns without re-opening the replay.
  const risk=/\b(?:wrong[- ]time|wrong slot|mistake|prevent|trust(?:ed)?|real booking|test next|improve|fix|change|avoid|safer|reliable|retry)\b/i;
  if((agent||replay||prior?.handoff==='about')&&risk.test(text)&&
     /\b(?:would|should|could|before|next|prevent|avoid|improve|fix|reduce|trust|test|retry)\b/i.test(text)&&!wantsPlayback){
    if((replay==='time'&&!/\breal booking\b/i.test(text))||/\b(?:wrong[- ]time|wrong slot|scroll)\b/i.test(text)){
      return about('I’d hide the requested time below the fold, move it to the last row, then remove it entirely. I’d check whether the agent scrolls or stops instead of picking a nearby time. Those are proposed tests.');
    }
    return about('I’d test what happens if a slot disappears between selection and review. Before allowing a real booking, I’d require a fresh availability check, a match on the exact time and explicit approval. This demo stops at review.');
  }
  if(/\b(?:35b|4b|holo)\b/i.test(text)||(context&&/\b(?:scores?|benchmark|how many|pass rate)\b/i.test(text))){
    if(/\b(?:scores?|benchmark|pass(?:ed)?|compare|comparison|learn|how many|results?|better|performance|accuracy|perform|versus|vs)\b/i.test(text)){
      if(/learn|comparison|takeaway/i.test(text))return about('Numbering the controls brought the 4B up to the 35B’s score, 3/5. I’d test clearer cues before paying for a bigger model. Five tasks can’t tell me if that holds across other sites.');
      return about('On five tasks with one action per turn, Holo 3.1 35B passed 3/5 with screenshots alone and 3/5 with numbered controls. The 4B went from 0/5 to 3/5 with numbers. Each setup ran once per task.');
    }
  }
  if((context||agent||/booking demo/i.test(text))&&!/\b(?:private|personal|calendar)\b/i.test(text)&&/\b(?:live|recorded|recording|real time|running now)\b/i.test(text)&&!/^\s*(?:play|watch|show)\b/i.test(text)){
    return about((replay?'That example is a recording. ':'')+(live?'On this Mac, choose “Check my calendars” to start a live check. Choose an open time to watch the local 4B fill a demo form up to review.':'The public demo plays recorded screenshots. Trying a different time uses a simulated calendar.'));
  }
  if((context||/\b(?:booking|bookings|calendar|calendars|personal schedule|browser|appointment)\b/i.test(text))&&/\b(?:calendars?|personal schedule|bookings?|book something|book it|clicking confirm|click confirm|without asking|without permission|prevent.{0,12}confirm)\b/i.test(text)&&
    /^(?:what|how|why|can|could|does|do|is|will|would|who|are)\b/i.test(text)){
    if(live&&/unintended|protect/i.test(text))return about('Only requests for demo dates and available hours can reach the booking service. The browser blocks the request that would create an appointment. The chat has no calendar write endpoint.');
    if(/confirm|prevent|unintended|protect|stops/i.test(text)){
      return about(live?'The local browser checks each click against the expected control and stops at review. It blocks submission requests even if the model points at Confirm.':'The replay only displays saved screenshots. Trying a time uses a demo calendar, and an email draft stays unsent until you send it.');
    }
    if(/personal schedule|my calendar/i.test(text))return about(live?'Only the Google and iCloud accounts synced on Alexandre’s Mac are checked for availability. The interview model receives no calendar results.':'No. This public page has no connection to personal calendars.');
    return about(live?'On this Mac, Condorchito checks free/busy on Alexandre’s synced Google and iCloud calendars when asked. It can’t read a visitor’s calendar or book anything.':'Visitors see saved runs and a demo calendar. This page can’t read personal calendars, send email or book anything.');
  }
  if(replay==='time' && /^(?:why|why did (?:it|that|he) fail|what (?:happened|went wrong))$/i.test(text)){
    return about('The 10:30 slot was below the visible list. Holo 35B selected 10:00 instead of scrolling. My review check caught the wrong time before confirmation.');
  }
  if((context||agent)&&/^(?:how did you build (?:it|that|this|condorchito)|how (?:does|did) (?:it|that|this|condorchito) work|what model (?:did you|does it) use)$/i.test(text)){
    return about('I give Holo 3.1 a screenshot with numbered controls. It chooses one action, Playwright executes it and I check the new screen. I tested 4B locally with MLX and 35B through H’s API on synthetic tasks.');
  }
  if(agent&&!wantsPlayback&&!/^(?:failed|failure|missed|wrong)\b/i.test(text)&&command!=='open'&&!/^(?:who|what) is /i.test(text)){
    return about('I built Condorchito to test whether a browser agent could handle unfamiliar booking forms. I compared Holo 3.1 4B and 35B on five tasks. Neither passed Easy!Appointments. One run filled every field but chose the wrong time.');
  }
  const failure=/\b(?:failed|failure|miss(?:ed)?|wrong|mistake|fail)\b/i.test(text);
  const another=/\b(?:new layout|another (?:one|layout|example|run)|different (?:layout|form)|cards)\b/i.test(text);
  const wantsAgent=/^(?:show me|can i see|can you show me|do you have|have you built) (?:your |the |a |an |any )?(?:browser |computer[- ]use |booking |ai )?agents?(?: in action| demo)?$/i.test(text);
  if(command==='open'||intent==='replay'||named||wantsAgent||
      (context&&((failure&&wantsPlayback)||another||/^(?:watch|show me|play|replay|try it)(?: (?:it|the replay|a replay|in action|again))?$/i.test(text)))){
    const run=failure?'time':another?'cards':'column';
    const intro=named&&/^(?:who|what) is /i.test(text)?'Condorchito is my browser agent. Here’s a recording of Holo 3.1 4B using a booking form. ':'';
    return {handoff:'replay',run,content:intro+recordings[run]};
  }
  return null;
}

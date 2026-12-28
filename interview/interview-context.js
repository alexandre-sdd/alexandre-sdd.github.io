import {identify,evidenceFor} from './evidence.js';

// Keep navigation, contact links and the identity disclosure available offline.
// Substantive interview responses go through the model.
export function profileReply(text){
  if(/^(?:what|how) can i try (?:on this site|here)[?.!]*$/i.test(text)){
    return {offerReplay:true,content:'You can ask about Alexandre’s work, watch Condorchito fill a form, or type “Try a demo” to explore Zeit and Tomorrow You.'};
  }
  if(/\b(?:what am i looking at|what is this (?:site|page|website)|what does this (?:site|page) do|are you (?:an? )?(?:ai|bot|chatbot|real person)|is this (?:an? )?(?:bot|chatbot|ai)|making (?:things|this) up)\b/i.test(text)){
    return {content:'I’m AI-lexandre, an AI guide to Alexandre’s portfolio. I can make mistakes. Check the linked sources for anything important.'};
  }
  if(/(?:contact|reach|email|joindre|écrire).*(?:interview|entretien|meeting|call)|(?:interview|entretien).*(?:contact|reach|email|joindre)/i.test(text)){
    return {contact:true,content:/entretien/i.test(text)?'Écris à Alexandre en proposant deux créneaux et ton fuseau horaire.':'Email Alexandre two possible times and your time zone.'};
  }
  return null;
}

export function interviewContext(messages,question,limit,docs){
  const turns=messages.filter(m=>m.content&&!m.isStreaming&&!m.interrupted&&!m.handoff&&!m.artifact);
  const last=turns.findLast(m=>m.role==='assistant');
  // Resolve only canonical IDs. No generated text can become evidence.
  const prior=last?.topics?.map(id=>docs.find(d=>d.id===id)).filter(Boolean)||[];
  const previous=prior.length?prior:identify(docs,last?.content||'').slice(0,2);
  const explicit=identify(docs,question);
  const replay=messages.at(-1)?.handoff==='replay'||messages.at(-1)?.handoff==='about';
  const reset=/\b(?:another project|different project|other project|autre projet|change of subject)\b/i.test(question);
  let scope=explicit.length?explicit:reset?[]:replay?[docs.find(d=>d.id==='condorchito')]:previous;
  if(!explicit.length&&scope.length===2){
    if(/\b(?:former|first one|premier)\b/i.test(question))scope=scope.slice(0,1);
    if(/\b(?:latter|second one|deuxième)\b/i.test(question))scope=scope.slice(1);
  }
  scope=scope.filter(Boolean).slice(0,2);
  const changed=scope.length&&scope.every(d=>!previous.includes(d));
  // A prior model answer is not an authoritative source. Keep a compact
  // sequence of interviewer references within this topic only.
  const scoped=[];
  if(!changed&&!reset){
    for(let i=turns.length-1;i>=0&&scoped.length<Math.min(2,limit);i--){
      const m=turns[i];
      if(m.topics?.length&&scope.length&&!scope.some(d=>m.topics.includes(d.id)))break;
      if(m.role==='user')scoped.unshift({role:'user',content:m.content.slice(0,260)});
    }
  }
  const history=scoped;
  const sources=scope.map(d=>({title:d.title,sourceType:d.experience?'experience':'project'}));
  const memoryState=sources.length?{activeTopic:scope[0].experience?'experience':'projects',lastIntent:'follow-up',
    askedEntities:sources.map(s=>s.title.slice(0,60)),recentSources:sources}:undefined;
  const replayKey=messages.at(-1)?.run||messages.at(-1)?.replay;
  const notes=scope.map(d=>d.title+'\n'+evidenceFor(d,question+(replayKey==='time'?' wrong time scroll':''),
    scope.length>1?480:740,history.map(t=>t.content).join(' ')));
  return {scope,history,memoryState,conversationSummary:notes.join('\n\n').slice(0,1500)};
}

export function modelQuestion(question,memory){
  const names=memory.scope.map(d=>d.title);
  const topic=names.length?' Focus on '+names.join(' and ')+'.':'';
  const brief=/\b(?:detail|detailed|words|sentences|long|paragraphs|détail)\b/i.test(question)?'':' Aim for 45 words.';
  const policy=[
    'Correct false premises. Never infer absence or access from missing evidence. Distinguish existing functionality, limitations and plans.',
    /\b(?:access|accès|dossiers?|patient data|permissions?)\b/i.test(question)?
      'State access or denial only with explicit evidence. Methodology and calibration cannot establish permissions.':'',
    /\b(?:deployed|who|used|shipped|launched|production|refresh)\b/i.test(question)?
      'Separate what was delivered from recommendations and unverified users.':'',
    /\b(?:dashboard|refresh|manual|gaps|permissions|department)\b/i.test(question)?
      'Do not promise ongoing support or extrapolate from validation gaps.':'',
    /\b(?:scores?|attempts?|configurations?|[0-9]\/[0-9]|benchmark)\b/i.test(question)?
      'Explain denominators and protocols. Do not rank unlike tests.':''
  ].filter(Boolean).join(' ');
  const prompt=question+'\n\n'+('Reply in the question’s language.'+brief+topic+
    ' Use the supplied portfolio notes for this topic. '+policy).trim();
  return prompt.length<=2000?prompt:question;
}

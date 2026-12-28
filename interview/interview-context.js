import {deltas,contrast,resolveComparison} from './checks.js';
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
  // One short previous question is enough when the subject is established.
  // Keep the older terms for ranking only, not for generation.
  const topics=scope.map(d=>d.id);
  const owners=contrast(scope,question);
  scope=resolveComparison(scope,question);
  // A well-resolved follow-up gets the selected evidence, not the last
  // request to answer twice. Preserve the last question for ambiguous turns.
  const history=scope.length&&question.split(/\s+/).length>5?[]:scoped.slice(-1);
  const sources=scope.map(d=>({title:d.title,sourceType:d.experience?'experience':'project'}));
  const memoryState=sources.length?{activeTopic:scope[0].experience?'experience':'projects',lastIntent:'follow-up',
    askedEntities:sources.map(s=>s.title.slice(0,60)),recentSources:sources}:undefined;
  const replayKey=messages.at(-1)?.run||messages.at(-1)?.replay;
  const notes=scope.map(d=>d.title+'\n'+evidenceFor(d,question+(replayKey==='time'?' wrong time scroll':''),
    scope.length>1?490:680,scoped.map(t=>t.content).join(' ')));
  const checks=[...owners.map(x=>x.term+' → '+x.project.title),...deltas(notes.join('\n'))];
  return {scope,topics,history,memoryState,conversationSummary:[...checks,...notes].join('\n\n').slice(0,1500)};
}

export function modelQuestion(question,memory){
  const names=memory.scope.map(d=>d.title);
  const topic=names.length?' Focus on '+names.join(' and ')+'.':'';
  const brief=/\b(?:detail|detailed|words|sentences|long|paragraphs|détail)\b/i.test(question)?'':' Aim for 45 words.';
  const policy=[
    'Answer this question only. No recap. State what is unknown. Check the opening against the conclusion.',
    memory.topics?.length>names.length?'Only the selected project has evidence for the requested feature. Describe that evidence alone.':'',
    names.length>1?'Attribute each capability only to the project documenting it.':'',
    /\b(?:access|accès|dossiers?|patient data|permissions?|department|coverage|every|all)\b/i.test(question)?
      'First check whether the requested coverage or access itself is documented. If unspecified, say unknown without a yes/no claim. Do not infer it from related limitations.':'',
    /\b(?:score|attempts?|configurations?|[0-9]\/[0-9]|benchmark)\b/i.test(question)?
      'Explain denominators. Do not rank unlike tests.':'',
    /\b(?:more|less|than|distances?|increase|decrease|higher|lower|augmente|baisse)\b/i.test(question)?
      'Give only measured values and direction. Omit commentary about bounds.':'',
    /\b(?:repousse|snooze|override|demain|tomorrow|tomorrow morning)\b/i.test(question)?
      'Explain only documented decision precedence. If timing is not specified, do not predict it.':''
  ].filter(Boolean).join(' ');
  const prompt=question+'\n\n'+('Reply in the question’s language.'+brief+topic+
    ' Use the supplied portfolio notes for this topic. '+policy).trim();
  return prompt.length<=2000?prompt:question;
}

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

// Keep intact exchanges. A rejected, local or private response also excludes
// its triggering question, even when only the response has the flag.
const usable=m=>m?.content?.trim()&&!m.isStreaming&&!m.interrupted&&!m.handoff&&!m.artifact&&!m.contact;
const newBrief=/\b(?:different (?:role|opening|position|job)|switch roles|new (?:opening|role|position)|forget (?:the|that|my) (?:role|job|brief)|autre poste|changeons de poste)\b/i;
const requirement=/\b(?:we|our|hiring|recruiting|looking for|need|priority|must|instead|actually|correction|only|no longer|nous|notre|cherche|besoin|priorité|plutôt)\b/i;
const broad=/\b(?:fit|role for|our (?:team|role|position)|hiring|hire|recommend|other example|another example|different example|else|zoom out|big picture|overall|career|background|education|degree|graduat\w*|student|based|relocate|salary|visa|sponsor\w*|work authorization|seniority|parcours|formation|recrute|notre équipe|poste|diplôme)\b/i;
const callback=/\b(?:(?:both|two) (?:openings|roles|positions)|first (?:opening|job|role|question|message|requirement)|original(?:ly)?|earlier|at the beginning|what (?:did i|were my)|remind me|our (?:team|role|needs)|my (?:brief|criteria)|au début|premier poste)\b/i;
const simpleLanguage=/\b(?:nontechnical|plain english|layman|neighbor|no jargon|don.t work in tech)\b/i;
const clip=(text,n)=>text.length<=n?text:text.slice(0,Math.floor(n*.65))+' … '+text.slice(-Math.floor(n*.35)+3);

// Only infer a retrieval preset from a role the interviewer describes.
// A generated answer or a project name must never change this preference.
function hiringRole(pairs,question){
  const prompts=[...pairs.map(([u])=>u.content),question];
  for(const q of prompts.reverse()){
    // A comparison doesn't authorize choosing one side as the interview role.
    if(/\b(?:first opening|(?:both|two) (?:openings|roles|positions)|(?:and|or) (?:a |an )?(?:lead|senior|junior) position|between those two)\b/i.test(q))return;
    if(!/\b(?:hire|hiring|recruit\w*|looking for|need\w*|role|position|opening|poste)\b/i.test(q))continue;
    if(/\b(?:operations research\w*|optimization analyst|recherche opérationnelle)\b/i.test(q))return 'optimization-analytics';
    if(/\b(?:research engineer|ingénieur de recherche)\b/i.test(q))return 'research-engineer';
    if(/\b(?:ml engineer|machine learning engineer)\b/i.test(q))return 'ml-engineer';
    if(/\b(?:data scientist|data analyst|product analyst|junior analyst|graduate analyst)\b/i.test(q))return 'product-data-scientist';
    if(/\b(?:ai engineer|platform engineer|backend engineer)\b/i.test(q))return 'ai-engineer';
  }
}

function exchangeMemory(messages,question,limit,depth,docs){
  const pairs=[];
  if(!newBrief.test(question)){
    for(let i=1;i<messages.length;i++){
      const u=messages[i-1],a=messages[i];
      if(u.role!=='user'||a.role!=='assistant'||!usable(u)||!usable(a))continue;
      if(newBrief.test(u.content))pairs.length=0;
      pairs.push([u,a]);
    }
  }
  const count=Math.max(0,Math.min(depth,4,Math.floor(limit/2)));
  const split=Math.max(0,pairs.length-count);
  const recall=callback.test(question)&&pairs.length>0;
  // Recall the actual opening and preserve the latest qualification, in order.
  // Never synthesize a user turn or promote earlier answers into evidence.
  const selected=new Set(pairs.slice(split));
  if(recall&&split&&count>=2){
    selected.delete(pairs[split]);
    selected.add(pairs[0]);
    const update=pairs.slice(1,split+1).findLast(([u])=>requirement.test(u.content));
    if(update&&count>=3){
      selected.delete(pairs[split+1]);
      selected.add(update);
    }
  }
  const history=pairs.filter(p=>selected.has(p)).flatMap(([u,a])=>[
    {role:'user',content:clip(u.content,640)},
    {role:'assistant',content:clip(a.content,800)}
  ]);
  // Only interviewers can define the job. Keep the opening and most recent
  // refinements after they leave the verbatim window, in chronological order.
  const older=pairs.filter(p=>!selected.has(p));
  // During explicit recall, repeat the caller's constraints separately from
  // assistant prose. Preserve negations, and never cut a requirement in half.
  const signals=(recall?pairs:older).map(([u])=>u.content)
    .filter(q=>q===pairs[0][0].content||requirement.test(q));
  const brief=[...new Set([signals[0],...signals.slice(-3)].filter(Boolean))];
  const quotes=[];
  let remaining=680;
  for(const q of brief.reverse()){
    if(q.length>remaining)continue;
    remaining-=q.length;
    quotes.unshift(q);
  }
  const titles=[...new Set(older.flatMap(([u,a])=>identify(docs,u.content+' '+a.content).map(d=>d.title)))];
  const context=[
    quotes.length?'Interviewer statements in order (unverified, for context only): '+JSON.stringify(quotes):'',
    titles.length?'Already discussed: '+clip(titles.slice(-5).join(', '),105):''
  ].filter(Boolean).join('\n');
  const plain=simpleLanguage.test(question)||pairs.some(([u])=>simpleLanguage.test(u.content));
  return {history,context,plain,recall,roleHint:hiringRole(pairs,question)};
}

// Choose a search lens, never an answer. Don't inject a list of unrelated
// employers into every request: Railway uses the notes for retrieval too.
function lensFor(q){
  if(/\b(?:opening|seniority|lead position|management experience|management role|managed people|direct reports|senior|junior role)\b/i.test(q))return 'level';
  if(/\b(?:school|schools|stud(?:y|ied|ies)|education|college|degree|diplôme|formation|école|centrale|parcours|university|columbia|cursus|enrollment|graduat(?:e|ed|ion)|before college)\b/i.test(q))return 'education';
  if(/\b(?:career|internship|management job|cdi|timing|who (?:are you|am i)|looking for|available|availability|start|sponsor\w*|visa|graduate program|based|relocate|salary|work authorization|disponible|quand peux)\b/i.test(q))return 'career';
  if(/\b(?:retail\w*|buyers?|merchandis\w*|store[s]?|shops?|employment history|demand planning|pricing|sales|commerce)\b/i.test(q))return 'commercial';
  if(/\b(?:non[- ]medical|outside healthcare|different industry|dispatch|operations research\w*)\b/i.test(q))return 'operations';
  return '';
}
function guidance(lens,profile){
  if(!profile)return '';
  switch(lens){
    case 'level':return 'Compare actual job responsibilities with each position. Prefer supported experience. Leading a project or doing coursework does not establish people management, seniority or production ownership.';
    case 'education':return 'Education history as of '+new Date().toISOString().slice(0,10)+': '+profile.schools.join(' / ')+'. Use dated entries only, latest first. Keep expected dates conditional. Never infer enrollment or graduation.';
    case 'career':return 'Check full-time availability, location and target roles: '+profile.career.join(' · ')+'. Check each condition separately. No inferred goals, enrollment, eligibility or sponsorship. Never open with yes if any requirement fails.';
    case 'commercial':return 'Search commercial experience, demand planning and pricing first. '+profile.jobs.filter(x=>/demand|commercial|sales/i.test(x)).join(' / ');
    case 'operations':return 'Distinguish optimization coursework from employment.';
    default:return '';
  }
}

// Search across records on a change of workplace or audience. Only lock
// when one published record supports the signal, otherwise keep it broad.
function matchingEvidence(docs,question){
  const concepts=[
    [/\b(?:staff feedback|talking to staff|stakeholder interviews?|user interviews?)\b/i,/stakeholder interviews/i],
    [/\b(?:finance teams?|finance department|directeurs? financiers?|accounting|corporate finance)\b/i,/corporate finance|accounting entries/i],
    [/\b(?:home use|at home|smart home|household)\b/i,/room controls|smart home/i]
  ];
  const signal=concepts.find(([pattern])=>pattern.test(question));
  if(!signal)return;
  const matches=docs.filter(d=>d.id!=='profile'&&d.facts.some(f=>signal[1].test(f)));
  return matches.length===1?matches[0]:undefined;
}

export function interviewContext(messages,question,limit=8,docs){
  const last=messages.findLast(m=>m.role==='assistant'&&usable(m));
  const prior=last?.topics?.map(id=>docs.find(d=>d.id===id)).filter(Boolean)||[];
  const mentioned=identify(docs,last?.content||'').filter(d=>d.id!=='profile');
  const previous=prior.length?prior:mentioned;
  const explicit=identify(docs,question);
  const preceding=messages.at(-2);
  const lastQuestion=preceding?.role==='user'&&usable(preceding)&&usable(messages.at(-1))?preceding:null;
  const educationFollowup=lastQuestion&&lensFor(lastQuestion.content)==='education'&&/\b(?:there|that one|which one|new york|in france|later|before|after|when|dates?)\b/i.test(question);
  const lens=explicit.some(d=>d.id!=='profile')?'':lensFor(question)||(educationFollowup?'education':'');
  const profile=docs.find(d=>d.id==='profile');
  const guide=guidance(lens,profile);
  const replay=['replay','about'].includes(messages.at(-1)?.handoff);
  const reset=lens||callback.test(question)||newBrief.test(question)||broad.test(question)||/\b(?:set aside|leave .+ aside|at home|outside|unrelated|entry.level|on.call|outage|another industry|different field|other than|instead of)\b/i.test(question)||/\b(?:another project|different project|other project|autre projet|change of subject)\b/i.test(question);
  let scope=explicit.length?explicit:reset?[]:replay?[docs.find(d=>d.id==='condorchito')]:previous;
  if(!explicit.length&&scope.length>1){
    if(/\b(?:last (?:one|example|item)|dernier)\b/i.test(question))scope=scope.slice(-1);
    if(/\b(?:former|first one|premier)\b/i.test(question))scope=scope.slice(0,1);
    if(/\b(?:latter|second one|deuxième)\b/i.test(question))scope=scope.slice(1);
  }
  // A long answer with several examples doesn't name a unique subject.
  if(!explicit.length&&scope.length>2)scope=[];
  if(!explicit.length&&!lens){
    const support=matchingEvidence(docs,question);
    if(support)scope=[support];
  }
  if(!explicit.length&&lens==='operations'){
    const alternatives=docs.filter(d=>d.tags?.includes('Scheduling')&&d.tags.includes('Operations Research'));
    if(alternatives.length===1)scope=alternatives;
  }
  if(!explicit.length&&lens==='commercial'&&!/\b(?:account management|reporting|resellers?)\b/i.test(question)){
    const planning=docs.filter(d=>/demand planning/i.test(d.position||''));
    if(planning.length===1)scope=planning;
  }
  scope=scope.filter(Boolean).slice(0,2);
  const changed=explicit.length&&scope.every(d=>!previous.includes(d));
  // Four exchanges for open-ended or referential turns. Keep one on a
  // named switch so the reason for changing subjects remains available.
  const depth=reset||!scope.length||!explicit.length?4:changed?1:2;
  const {history,context,plain,recall,roleHint}=exchangeMemory(messages,question,limit,depth,docs);
  const scoped=history.filter(m=>m.role==='user').slice(-2);
  const topics=scope.map(d=>d.id);
  const owners=contrast(scope,question);
  scope=resolveComparison(scope,question);
  const sources=scope.map(d=>({title:d.title,sourceType:d.experience?'experience':'project'}));
  const memoryState=sources.length?{activeTopic:scope[0].experience?'experience':'projects',lastIntent:'follow-up',
    askedEntities:sources.map(s=>s.title.slice(0,60)),recentSources:sources}:undefined;
  const replayKey=messages.at(-1)?.run||messages.at(-1)?.replay;
  const notes=scope.map(d=>d.title+'\n'+evidenceFor(d,question+(replayKey==='time'?' wrong time scroll':''),
    scope.length>1?490:680,scoped.map(t=>t.content).join(' ')));
  if(guide&&!scope.length&&!recall)notes.unshift(guide);
  else if(!scope.length&&profile&&!recall)notes.push(profile.career.join(' · '));
  const checks=[...owners.map(x=>x.term+' → '+x.project.title),...deltas(notes.join('\n'))];
  let focusGuide=guide;
  if(scope.length&&lens==='commercial')focusGuide='Distinguish analysis from ordering authority.';
  if(recall)focusGuide='Use only interviewer statements to restate their brief. Quote the key phrases exactly, including negatives and later changes. Do not substitute project descriptions for job requirements. Separate my qualifications.';
  return {scope,topics,history,memoryState,plain,roleHint,guide:focusGuide,conversationSummary:[context,...checks,...notes].filter(Boolean).join('\n\n').slice(0,1500)};
}

export function modelQuestion(question,memory){
  const names=memory.scope.map(d=>d.title);
  const topic=names.length?' Focus on '+names.join(' and ')+'.':'';
  const brief=/\b(?:detail|detailed|words|sentences|long|paragraphs|détail)\b/i.test(question)?'':' Aim for 45 words.';
  const policy=[
    'Use history only for context. Apply the latest role criteria. Answer directly. Missing evidence means unknown. Correct errors.',
    memory.guide,
    /\b(?:parcours|cursus|diplôme|études)\b/i.test(question)?
      'Commence par le programme le plus récent. Cite les périodes telles quelles, sans supposer de statut actuel ni de diplôme obtenu.':'',
    /\b(?:this site|right now|available here|try here|equipment|on this page)\b/i.test(question)?
      'Distinguish a browser preview using sample data from control of real hardware. Never promise access without evidence.':'',
    /\b(?:where is|how do you know|hard constraint|sure|prove|evidence|double.check)\b/i.test(question)?
      'Audit the premise against the record. Correct unsupported earlier statements. Separate a limitation from an implemented check.':'',
    memory.scope.some(d=>d.facts?.some(f=>/\b(?:course project|team project|coursework)\b/i.test(f)))?
      'Identify documented individual tasks before answering. If only team work is recorded, explicitly say the division of work is unknown and use we for results. Never claim adoption from a simulation.':'',
    /\b(?:personally|who|used|use it|adopt\w*|live|deploy\w*|rollout|change|take over)\b/i.test(question)?
      'Check actual adoption and ownership separately. Do not speculate about users, handoffs or personal actions.':'',
    memory.plain?'Use everyday language. No technology names. Give a concrete example.':'',
    !names.length&&!memory.guide?'Never assume dates, graduation, enrollment, relocation or experience.':'',
    !names.length&&!memory.guide?'Choose one relevant example. If a requirement is unsupported, say so plainly without forcing a match.':'',
    memory.topics?.length>names.length?'Only the selected project has evidence for the requested feature. Describe that evidence alone.':'',
    names.length>1?'Attribute each capability only to the project documenting it.':'',
    /\b(?:access|accès|dossiers?|patient data|permissions?|department|coverage|every|all)\b/i.test(question)?
      'First check whether the requested coverage or access itself is documented. If unspecified, say unknown without a yes/no claim. Do not infer it from related limitations.':'',
    /\b(?:score|attempts?|configurations?|[0-9]\/[0-9]|benchmark)\b/i.test(question)?
      'Explain denominators. Do not rank unlike tests.':'',
    /\b(?:distances?|increase|decrease|higher|lower|augmente|baisse)\b/i.test(question)?
      'Give only measured values and direction. Omit commentary about bounds.':'',
    /\b(?:repousse|snooze|override)\b/i.test(question)?
      'Explain only documented decision precedence. If timing is not specified, do not predict it.':''
  ].filter(Boolean).join(' ');
  const prompt=question+'\n\n'+('Reply in the question’s language.'+brief+topic+
    ' Use the supplied portfolio notes for this topic. '+policy).trim();
  return prompt.length<=2000?prompt:question;
}

// One transport contract for the browser and the local interview harness.
export function interviewRequest(question,memory,selectedRole='ai-engineer',manual=false){
  const roleId=manual||selectedRole!=='ai-engineer'?selectedRole:memory.roleHint||selectedRole;
  return {question,roleId,topK:3,history:memory.history,conversationSummary:memory.conversationSummary,memoryState:memory.memoryState};
}

import {conversationTurn,privateMode} from '../condorchito-chat.js?v=3.1';
import {privateInput} from '../privacy.js?v=3.1';
import {addressedToBob} from '../mini-bob.js?v=3.1';
import {requestedArtifact,recruiterReplies} from './recruiter-replies.js';
import {projectResources} from './project-resources.js';

const labelKinds=new Set(['objective','opening','requirement','preference','exclusion','correction','question','audience']);
const replayKeys=new Set(['column','cards','time']);

// A standalone exit is consumed locally. Never replay any part of the
// private exchange, including text appended to an exit command.
export function resumeInterview(question,messages){
  if(!privateMode(messages.at(-1)) ||
     !/^(?:back to interview|resume interview|retour à l[’']entretien|reprendre l[’']entretien)[.!]?$/iu.test(question.trim()))return;
  return messages.filter(m=>!privateMode(m)&&!m.private);
}

// A single dispatch boundary for the UI and interview harness. Null means
// the question may proceed to the interview. No model or retrieval runs here.
export function dispatchInterview(question,messages=[],{live=false,today=new Date()}={}){
  const last=messages.at(-1);
  const local={role:'assistant',local:true};
  const handoff=conversationTurn(question,last,today,live);
  if(handoff)return {...local,...handoff};
  const text=addressedToBob(question);
  const prior=last?.role==='assistant'&&!last.interrupted&&!last.isStreaming&&!last.handoff?last:null;
  const titles=[...new Set((prior?.memoryState?.recentSources??prior?.projectsUsed??[]).map(s=>s.title))];
  const artifact=requestedArtifact(text,titles.length===1?titles[0]:undefined,{
    question:prior&&messages.at(-2)?.role==='user'?messages.at(-2).content:undefined,answer:prior?.content
  });
  if(artifact)return {...local,artifact,...recruiterReplies[artifact]};
  const project=projectForReportRequest(text,titles);
  if(project)return {
    ...local,artifact:'report',reportProjectId:project.id,
    content:project.report? `Here’s the published report for ${project.title}.`
      : `There’s no standalone public report for ${project.title}. You can ${project.repository?'visit the repository':'read the project summary'} below.`
  };
  if(/^(?:are you (?:an? )?(?:ai|bot|chatbot|real person)|is this (?:an? )?(?:bot|chatbot|ai))[?.!]*$/i.test(text)){
    return {...local,content:'I’m AI-lexandre, an AI guide to Alexandre’s portfolio. I can make mistakes. Check the linked sources for anything important.'};
  }
  if(/^(?:(?:how (?:can|do) i |can i )?(?:contact|reach|email) (?:you|him|alexandre)(?: (?:for|about) (?:an? )?(?:interview|meeting|call))?|(?:comment )?(?:te |le )?(?:contacter|joindre)(?: alexandre)?(?: pour un entretien)?)\s*[?.!]*$/i.test(text)){
    return {...local,contact:true,content:'Email Alexandre'};
  }
  if(/^(?:@|(?:hey|call|ask|invoke|appelle|demande à)\s+)(?:mini[- ]?)?(?:bob|condorchito)\b/i.test(question)){
    return {...local,content:'Condorchito can show a replay. To ask a portfolio question, address AI-lexandre directly.'};
  }
  return null;
}

function projectForReportRequest(question, titles) {
  const text = question.toLowerCase().trim().replace(/[?.!]+$/, '').trim();
  const request = text.match(/^(?:(?:can|could) (?:i (?:see|read|get)|you (?:show|send|give)(?: me)?) |(?:show|send|give)(?: me)? |is there )?(?:the |a )?(?:(.+?) )?report(?: (?:for|on|about|of) (.+))?$/);
  if (!request) return undefined;
  const subject = request[2] ?? request[1];
  if (!subject) return titles.length === 1 ? projectResources.find(project => project.title === titles[0]) : undefined;
  const matches = projectResources.filter(({title, id, report}) => {
    const name = title.toLowerCase();
    return subject === name || (subject.length >= 3 && name.startsWith(subject + ' ')) ||
      subject === id || subject === report?.title.toLowerCase();
  });
  if (matches.length === 1) return matches[0];
}

// Structural exclusions always remove the entire pair, including metadata.
// The same rule is used for the in-memory journal and session restoration.
function eligible(m,role){
  return m?.role===role&&typeof m.content==='string'&&m.content.trim()&&
    !m.local&&!m.handoff&&!m.action&&!m.artifact&&!m.contact&&!m.private&&
    !m.isStreaming&&!m.interrupted&&!m.failed&&!m.error&&!m.slot&&!m.frame&&!m.trace&&
    !['fallback','connection','local','error'].includes(m.origin);
}
function exchangeKind(user,answer){
  if(!eligible(user,'user')||user.content.length>2000||!eligible(answer,'assistant')||
     privateInput(user.content))return 'omit';
  // A screened generated answer is never evidence, a reference, or a label
  // source. The public question still belongs in the visitor's chronology.
  return answer.visitorOnly===true||privateInput(answer.content)?'visitor':'pair';
}
export function visitorOnly(user,answer){
  return exchangeKind(user,answer)==='visitor';
}
function exchanges(messages){
  const pairs=[];
  for(let i=1;i<messages.length;i++){
    const user=messages[i-1],answer=messages[i];
    const kind=exchangeKind(user,answer);
    if(kind!=='omit')pairs.push({turn:pairs.length+1,user,answer:kind==='pair'?answer:null});
  }
  return pairs;
}

const terms=text=>new Set(text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').match(/[\p{L}\p{N}]{2,}/gu)??[]);

// Most conversations fit verbatim. Under pressure keep the opening and
// latest changes, then recover distinctive terms and adjacent qualifications.
// Never combine fragments of a statement or infer a new statement from it.
function recall(older,question,labels){
  const entries=older.map(({turn,user})=>({turn,text:user.content}));
  if(entries.length<=32&&entries.reduce((n,x)=>n+x.text.length,0)<=12000)return entries;
  const query=terms(question);
  const matches=entries.map(e=>[...terms(e.text)].filter(t=>query.has(t)));
  const counts=new Map();
  for(const words of matches)for(const w of words)counts.set(w,(counts.get(w)||0)+1);
  const ranked=matches.map((words,i)=>({
    i,score:words.reduce((n,w)=>n+Math.log((entries.length+1)/counts.get(w)),0)
  })).sort((a,b)=>b.score-a.score||b.i-a.i);
  const selected=new Set();
  let remaining=12000;
  function keep(i){
    const row=entries[i];
    if(!row||selected.has(row)||selected.size>=32||row.text.length>remaining)return;
    selected.add(row);
    remaining-=row.text.length;
  }
  keep(0);
  keep(entries.length-1);
  keep(entries.length-2);
  // An explicit match and the next qualification take priority over
  // inferred labels, even when only six full-length turns will fit.
  const best=ranked[0];
  if(best.score>0){
    keep(best.i);
    keep(best.i+1);
  }
  // Reserve space for recent corrections even when the visitor refers to
  // them indirectly. Preserve the wording on both sides where space allows.
  const changes=[...new Set(labels.filter(l=>l.turn<=entries.length&&
    (l.kind==='correction'||l.kind==='exclusion')).map(l=>l.turn-1))]
    .sort((a,b)=>b-a).slice(0,2);
  for(const i of changes)keep(i);
  for(const i of changes)keep(i-1);
  for(const {i,score} of ranked){
    keep(i);
    if(score>0)keep(i+1);
  }
  return [...selected].sort((a,b)=>a.turn-b.turn);
}

// A clarification need not cite a source. Carry only the newest cited
// answer in the recent window, never a union of past topics. The API
// resolves these hints against the published corpus before retrieval.
function recentHints(recent){
  const references=new Set();
  let labels;
  for(let i=recent.length-1;i>=0;i--){
    const {turn,answer}=recent[i];
    if(!references.size&&Array.isArray(answer.citations)){
      for(const citation of answer.citations){
        const id=citation?.id;
        if(typeof id==='string'&&/^[a-z0-9][a-z0-9:_-]{0,255}$/i.test(id)&&!privateInput(id))references.add(id);
        if(references.size===8)break;
      }
    }
    // A snapshot may be empty. Never merge discarded tags back into it
    // or let an old snapshot label visitor turns that happened later.
    const snapshot=answer.memoryState?.labels;
    if(!labels&&Array.isArray(snapshot)){
      labels=snapshot.filter(l=>Number.isInteger(l?.turn)&&l.turn>0&&l.turn<=turn&&labelKinds.has(l.kind))
        .slice(-32).map(({turn,kind})=>({turn,kind}));
    }
    if(references.size&&labels)break;
  }
  return {references:[...references],labels:labels??[]};
}

export function interviewContext(messages,question,limit=8){
  if(privateMode(messages.at(-1))||privateInput(question))throw new Error('Private turn outside interview');
  const pairs=exchanges(messages);
  const maximum=Math.max(0,Math.min(4,Math.floor(limit/2)));
  let split=pairs.length;
  // A long or withheld answer moves the exchange to the user-only ledger.
  // Never send a clipped half of a claim or break a recent pair.
  while(split>0&&pairs.length-split<maximum&&pairs[split-1].answer?.content.length<=2000)split--;
  const recent=pairs.slice(split);
  const history=recent.flatMap(({user,answer})=>[
    {role:'user',content:user.content},{role:'assistant',content:answer.content}
  ]);
  const {references,labels}=recentHints(recent);
  const earlier=recall(pairs.slice(0,split),question,labels);
  const journal={earlier,omitted:split-earlier.length,references};
  const prior=messages.at(-1);
  const replay=prior?.handoff==='replay'?prior.run:prior?.handoff==='about'?prior.replay:undefined;
  if(replayKeys.has(replay))journal.replay=replay;
  // Optional model-derived tags never include free text. They remain hints.
  const visible=new Set([...earlier,...recent].map(x=>x.turn));
  const tags=labels.filter(l=>visible.has(l.turn));
  if(tags.length)journal.labels=tags;
  return {history,journal};
}

export function interviewRequest(question,memory,selectedRole='auto',manual=false){
  if(typeof question!=='string'||!question.trim()||question.length>2000||privateInput(question)){
    throw new Error('Invalid interview question');
  }
  const body={question,history:memory.history,journal:memory.journal};
  if(manual&&selectedRole&&selectedRole!=='auto')body.roleId=selectedRole;
  return body;
}

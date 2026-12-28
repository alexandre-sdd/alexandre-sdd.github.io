import {agentFacts} from './agent-evidence.js';
import {projectResources} from './project-resources.js';

const aliases={
  'ai-lexandre':['ai lexandre','ailexandre','this chatbot'],
  'tomorrow-you':['tomorrow you','tmr you'],
  'appointment-scheduling-dynamics':['cuimc','columbia doctors','no show','no shows'],
  'career-crm':['crm'], 'nba-scheduling':['nba'],
  'emerging-market-fx-forecasting':['fx','emerging market','currency','currencies'],
  'childcare-deserts-nyc':['childcare'], 'linkedin-note-copilot':['linkedin note'],
  'chanel-europe-analytics-pipeline':['chanel','craft'],
  'forvia-camera-radar-fusion-prototype':['forvia'],
  condorchito:['holo','holo1','35b','4b','easy appointments','browser agent','browser agents','mini bob'],
  profile:['availability for work','full time','start date','can you start','could you start','disponible','commencer']
};
const norm=s=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^a-z0-9]+/g,' ').trim();
const terms=s=>new Set(norm(s).split(' ').filter(x=>x.length>3||/\d/.test(x)));
const dictionary={annulation:'cancellation cancel future',absence:'attendance show',planning:'scheduling',relance:'message outreach completed',contact:'communication',recommandation:'recommendation',equipe:'team',deployed:'prototype production deployment',dashboard:'dashboard refresh prototype',preview:'preview sample',automatique:'automatic',
  relancee:'completed message',manuels:'manual',repousse:'snoozes manual waiting',tache:'queue snoozes',gagne:'priorities manual',choix:'manual',automatiquement:'automatically',
  failed:'failure wrong time',fail:'failure wrong time',live:'live status',score:'scores passed',
  layout:'layouts cards',attempts:'configurations inputs',screen:'screenshot',absences:'attendance',
  bulb:'light device',bulbs:'lights devices',updates:'status subscriptions',permissions:'access',tiny:'low volume extreme',distorting:'misleading limitations',spoken:'voice',speech:'voice',kilometre:'travel realized',distances:'realized travel',coverage:'exports'};
const keywords=s=>terms(s+' '+norm(s).split(' ').map(w=>dictionary[w]||'').join(' '));

function facts(p){
  const l=p.learning||{};
  return [p.result,...(p.sourceKnowledge||[]).flatMap(n=>n.facts||[]),...(p.highlights||[]),l.role,
    ...(l.failures||[]),...(l.decisions||[]),...(l.tradeoffs||[]),p.summary,
    ...(l.nextImprovements||[]).map(t=>'Planned only — '+t)].filter(t=>typeof t==='string'&&t.length);
}

// Local retrieval works only on the portfolio's published data. Do not index
// generated turns, calendar results, private traces or interview messages.
export function buildIndex(content,scores){
  const docs=projectResources.map(p=>{
    const item=[...content.projects,...content.caseStudies].find(x=>x.id===p.id);
    return {...p,tags:item?.tags,facts:item?facts(item):[p.role,p.result].filter(Boolean)};
  });
  for(const entry of content.experience){
    const match=docs.find(d=>aliases[d.id]?.some(name=>norm(entry.company).includes(name)));
    if(match){match.facts.push(...facts(entry));continue}
    const title=entry.company.split(',')[0];
    const id=norm(title).includes('nantes')?'nantes':norm(title).split(' ')[0];
    docs.push({id,title,page:'/work/#experience',facts:facts(entry),experience:true,position:entry.role});
  }
  const career=[content.name,content.targetRoleLine,content.location,content.recruiterQuickFacts?.searchGeography].filter(Boolean);
  const schools=(content.education||[]).map(e=>[e.school,e.degree,e.dates].join(' · '));
  const jobs=content.experience.map(e=>[e.company,e.role,e.dates].join(' · '));
  docs.push({id:'profile',title:'Profile',page:'/work/',career,schools,jobs,
    facts:[...career,...schools,...jobs,...content.heroProofBullets]});
  docs.push({id:'condorchito',title:'Condorchito',page:'/condorchito.html',facts:agentFacts(scores)});
  for(const doc of docs)doc.keys=doc.id==='profile'?aliases.profile:[doc.title,doc.id,...aliases[doc.id]||[]].map(norm);
  return docs;
}
export function identify(docs,text){
  const value=' '+norm(text)+' ';
  return docs.map(doc=>({doc,pos:Math.min(...doc.keys.map(k=>value.indexOf(' '+k+' ')).filter(i=>i>=0))}))
    .filter(x=>Number.isFinite(x.pos)).sort((a,b)=>a.pos-b.pos).map(x=>x.doc);
}

export function evidenceFor(doc,question,max,previous=''){
  const query=keywords(question);
  const context=keywords(previous);
  const candidates=[...new Set(doc.facts)].map((fact,i)=>{
    const words=terms(fact);
    const overlap=[...query].filter(w=>words.has(w)).length;
    const boundary=/\b(?:only|prototype|not|never|incomplete|without|ongoing|planned|future|rather than|unavailable)\b/i.test(fact);
    const related=[...context].filter(w=>words.has(w)).length;
    return {fact,score:overlap*4+Math.min(3,related)+(i===0?2:0)+(boundary?1:0)};
  }).sort((a,b)=>b.score-a.score);
  let result='';
  const seen=[];
  for(const {fact} of candidates){
    if(result.length+fact.length+1>max)continue;
    const words=terms(fact);
    if(seen.some(set=>[...words].filter(w=>set.has(w)).length>0.67*words.size))continue;
    seen.push(words);
    result+=fact+'\n';
  }
  return result.trim();
}

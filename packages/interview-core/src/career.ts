import { loadGeneratedCorpus, loadPortfolioContent } from "./corpus.js";
import { ownerFacts, portfolioFacts } from "./knowledge.js";
import type { KnowledgeFact, PortfolioContent } from "./types.js";

// One short account of who, where and when, read from the published page and
// the reviewed facts. It travels with every request, so an ordinary question
// never depends on what the search happened to rank. Nothing is typed here.
export interface Position {
  sourceId:string; key:string; employer:string; role:string; from:string; to:string; city:string;
}
export interface Career {
  name:string; headline:string; about:string; availability:string;
  positions:Position[];
  schools:{sourceId:string, school:string, degree:string, dates:string, completed:boolean}[];
  flagship:KnowledgeFact[];
  workAuthorizationPublished:boolean;
}

export const monthOf=(s:string)=>{const at=Date.parse("1 "+s.trim()+" UTC");return Number.isFinite(at)?at:undefined;};
const simple=(s:string)=>s.normalize("NFKD").toLowerCase().replace(/\p{M}/gu,"").replace(/[^a-z0-9]+/g," ").trim();
// The word a visitor would use for each employer.
const shared=/^(?:junior|centralesupelec|jcs|university|hospital|group|business|school|europe|and|co|global)$/;
const flagships=["bio:craft-build","bio:craft-rollout","experience:hospital-flow","experience:hospital-scheduling","project:ai-lexandre:summary","project:tomorrow-you:summary"];

export function readCareer(content:PortfolioContent):Career {
  const positions=content.experience.map((e,i):Position=>{
    const [from,to=from]=e.dates.split(" - ");
    const key=simple(e.company).split(" ").find(w=>w.length>=4&&!shared.test(w))??simple(e.company);
    return {sourceId:"experience:"+i,key,employer:e.company,role:e.role,from,to,city:e.location};
  }).sort((a,b)=>(monthOf(a.from)??0)-(monthOf(b.from)??0)||(monthOf(a.to)??0)-(monthOf(b.to)??0));
  const facts=[...portfolioFacts,...ownerFacts].filter(f=>f.public);
  return {
    name:content.name, headline:content.headline, about:content.about, availability:content.availability,
    positions,
    schools:content.education.map((e,i)=>({sourceId:"education:"+i,school:e.school,degree:e.degree,dates:e.dates,
      completed:facts.some(f=>f.sourceId==="education:"+i&&f.status==="completed")})),
    flagship:flagships.flatMap(id=>facts.find(f=>f.sourceId===id)??[]),
    workAuthorizationPublished:/\b(?:visa|work authori[sz]ation|citizen|sponsorship)\b/i.test(JSON.stringify(content))
  };
}

/** Work with nothing newer after it, by the published dates. Latest first. */
export function recentWork(c=career()) {
  const at=(s:string)=>monthOf(s)??0;
  return c.positions.filter(p=>!c.positions.some(x=>at(x.from)>at(p.to)))
    .sort((a,b)=>at(b.to)-at(a.to)||at(b.from)-at(a.from));
}

let cached:Career|undefined;
export const career=()=>cached??=readCareer(loadPortfolioContent());

/** The same facts as compact text for the model, with their source IDs. */
export function careerSheet(c=career(), given=new Set<string>()) {
  // A fact that the request already carries is named here, not repeated.
  const once=(id:string,text?:string)=>given.has(id)?undefined:text;
  const fact=(id:string)=>ownerFacts.find(f=>f.public&&f.sourceId===id);
  return {
    person:c.name+". "+c.headline+". "+c.about,
    mostRecentWork:recentWork(c).map(p=>({sourceId:p.sourceId,employer:p.employer,role:p.role,dates:p.from+" to "+p.to})),
    jobsInDateOrder:c.positions.map((p,i)=>({order:i+1,sourceId:p.sourceId,employer:p.employer,role:p.role,dates:p.from+" to "+p.to,place:p.city})),
    schools:c.schools.map(s=>({sourceId:s.sourceId,school:s.school,degree:s.degree,dates:s.dates,
      status:s.completed?"completed":/^Dipl/.test(s.degree)?"all requirements completed, diploma being issued":"dates only"})),
    projects:c.flagship.map(f=>({sourceId:f.sourceId,stage:f.status,text:once(f.sourceId,f.en)})),
    thisChat:{sourceId:"project:ai-lexandre:summary",text:"I built this chat, both the web page and the API."},
    wants:{sourceId:"bio:career",text:once("bio:career",fact("bio:career")?.en)},
    managingPeople:{sourceId:"bio:management",text:once("bio:management",fact("bio:management")?.en),closest:["bio:mentoring","bio:club"]},
    availableFullTime:{sourceId:"overview:availability",from:c.availability},
    contact:"Résumé and email link are on this page. Email is best.",
    workAuthorization:c.workAuthorizationPublished?undefined:"Not published. Say it is best settled by email, then answer the rest of the question."
  };
}

/** The part of the sheet that opens a conversation. */
export function openingSheet(c=career()) {
  const {person,mostRecentWork,wants,availableFullTime,contact}=careerSheet(c);
  return {person,mostRecentWork,wants,availableFullTime,contact};
}

/** Published records behind the sheet, so that a reply can cite them. */
export function careerRecords() {
  const c=career();
  const ids=new Set([...c.positions,...c.schools].map(x=>x.sourceId).concat(c.flagship.map(f=>f.sourceId),"overview:profile","overview:availability"));
  return loadGeneratedCorpus().chunks.filter(chunk=>ids.has(chunk.id));
}

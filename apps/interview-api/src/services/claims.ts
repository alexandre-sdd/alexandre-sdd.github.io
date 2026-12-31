import { ownerFacts, scoreSupport, type KnowledgeFact, type ScoreSupport } from "@portfolio/interview-core";
import { checkClaims, measurementMismatch } from "./grounding.js";
import type { LlmGenerationInput } from "./interview-service.js";
import { boundary } from "./sensitive.js";

export type Failure = "measurement" | "attribution" | "scope" | "outcome" | "qualification" |
  "identity" | "status" | "commitment" | "action" | "privacy";
export interface Verification {
  reason?: Failure;
  gap?: "availability"|"employment"|"compensation"|"deployment"|"adoption"|"responsibility"|"location"|"date";
  assignmentId?: string;
  citationIds: string[];
  profileIds: string[];
  checks: string[];
  unsupportedReferences: string[];
}

interface RecordView {
  id: string;
  assignment: string;
  title: string;
  text: string;
  employer?: string;
  fact?: KnowledgeFact;
}

const normalize = (s:string) => s.normalize("NFKD").toLowerCase().replace(/[\p{M}\p{Cf}*_]/gu,"")
  .replace(/[^\p{L}\d]+/gu," ").trim();
const includes = (s:string, term:string) => !!term && (" "+s+" ").includes(" "+normalize(term)+" ");
const words = (s:string) => new Set(normalize(s).split(" ").filter(t => t.length>=4 &&
  !/^(?:that|this|with|from|were|have|would|they|also|been|could|first|there|then|about|their|your|dans|pour|avec|sont|nous|vous|fait|cette|plus|travail|work|team|equipe)$/.test(t)));
function overlap(left:Set<string>,right:Set<string>) {
  let n=0;
  for(const term of left)if(right.has(term))n++;
  return n;
}

// Only the records supplied for this generation may confer authority. Keep
// each assertion tied to an individual source, including owner-only updates.
function records(input:LlmGenerationInput, language:string) {
  const result:RecordView[]=[];
  const passage=(fact:KnowledgeFact)=>language==="fr"?fact.fr:fact.en;
  for(const {chunk} of [...input.evidence,...input.chronology]){
    const {id,title,sourceId,sourceType}=chunk;
    const employer=sourceType==="experience"?sourceId.split(/[,:]/)[0]:undefined;
    const assignment=chunk.assignmentId??chunk.projectId??id;
    if(chunk.facts?.length){
      for(const fact of chunk.facts){
        if(fact.public && fact.origin==="portfolio" && fact.sourceId===id)
          result.push({id,title,employer,assignment:fact.assignmentId,text:passage(fact),fact});
      }
    }else result.push({id,title,employer,assignment,text:chunk.text});
  }
  for(const fact of ownerFacts)if(fact.public){
    result.push({id:fact.sourceId,title:"",assignment:fact.assignmentId,text:passage(fact),fact});
  }
  return result;
}

function assignments(pool:RecordView[], text:string) {
  const direct=new Set<string>(), byEmployer=new Set<string>();
  const t=normalize(text);
  for(const record of pool){
    const {assignment,employer,fact}=record;
    const aliases=fact?.aliases??[];
    if(aliases.some(a=>includes(t,a)) || (assignment.length>=4 && includes(t,assignment))) direct.add(assignment);
    if(employer){
      const first=normalize(employer).split(" ")[0];
      if(includes(t,employer) || (first.length>=4 && includes(t,first)))byEmployer.add(assignment);
    }
  }
  return {direct, byEmployer};
}
function single(ids:Set<string>){ return ids.size===1?[...ids][0]:undefined; }

export function matchAssignment(input:LlmGenerationInput, text:string) {
  const {direct,byEmployer}=assignments(records(input,"en"),text);
  return single(direct.size?direct:byEmployer);
}

// Clause boundaries only scope a risk. No part of the draft can be
// independently approved, removed, rewritten or published here.
const split=/(?<=\?)|[!;\n]+|\.(?=\s|$)|\b(?:but|however|mais|pourtant|because|since|car|puisque|as when|whereas|alors que)\b|\b(?:and|et)\s+(?=(?:\w+ed|drew|built|ran|led|saw|cut|made|took|won|got|concu|construit|cree|developpe)\b)|(?:,|\band\b|\bet\b)\s*(?=(?:i|we|my|our|the team|nous|on a|je|j['’]|mon|notre|l['’]équipe)\b)/iu;
const uncertain=/\b(?:can t|cannot|don t|do not|unable to|couldn t|ne peux pas|ne sais pas|n ai pas|pas de|aucune?|no (?:measured|verified|documented|evidence|proof|figures?|data)|unknown|unconfirmed|not measured|non mesure|inconnu|non confirme)\b/;
const tentative=/\b(?:i d|we d|would|could|might|should|if we|if i|imagine|suppose|for example assume|je \w+rais|nous \w+rions|je proposerais|si je|si on|on pourrait|hypothet\w*|proposed|recommended|recommend|planned|intended|recommande|envisage|prevu|objectif)\b/;
const historical=/\b(?:(?:i|we|they|our team|my team|he|she)(?: ve| have| had| also| actually| personally| once)* (?:\w+ed|was|were|built|made|led|ran|saw|grew|drove|won|had|got|cut|beat|drew|wrote)|j ai|nous avons|on a|j etais|ils ont|we achieved|which (?:\w+ed|was)|as (?:i|we) did)\b/;
const literalCount=/\d|\b(?:percent|per cent|pour cent|dozen|hundred|thousand|millions?|cent|mille)\b/;
const countUnit=/\b(?:users?|clients?|customers?|members?|months?|years?|years? of experience|engineers?|reports?|employees|people|companies|membres?|mois|ans?|annees?|ingenieurs?|utilisateurs?|entreprises?|personnes?)\b/;
const numeric=/\d|\b(?:two|three|four|five|six|seven|eight|nine|ten|dozen|hundred|thousand|millions?|deux|trois|quatre|cinq|sept|huit|neuf|dix|cent|mille)\b/;
const employment=/\b(?:i (?:currently |still |now )?(?:work (?:at|for)|(?:am|m) (?:currently |still |now )?(?:(?:un)?employed|working (?:at|for)|(?:an? |the )(?:\w+ ){1,4}at|(?:currently|still) at))|my (?:current )?(?:employer|job) is|je (?:suis (?:en poste|sans emploi|au chomage|salarie)|travaille (?:chez|pour)|suis (?:actuellement )?(?:\w+ ){1,4}chez)|mon employeur)\b/;
const credential=/\b(?:phd|doctorat|certified|certification|certifie|degree|diplome|graduated|titulaire|(?:completed|earned|hold|received|have|obtained|obtenu|termine) (?:\w+ ){0,3}(?:ms|msc|mba|bsc|ma degree|master|bachelor)|holds? a|have (?:an? |my )(?:mba|masters?|bachelor)|j ai (?:un |mon )(?:master|mba|doctorat))\b/;
const leadership=/\b(?:led|managed(?! to )|supervised|directed|headed|oversaw|owned|responsible for|in charge of|dirige|pilote|supervise|encadre|gere|responsable|i (?:lead|manage|run|own) (?:the |a |an |my |our )?(?:\w+ ){0,2}(?:operations|payroll|company|department|team|engineers|people|reports|group|project|division|staff)|(?:i (?:was|am|m)|as|j etais|je suis) (?:the |le )?(?:head of|director of|directeur)|direct reports?|hiring|recrute)\b/;
const deployment=/\b(?:deploy(?:ed|ment)?|launched|went live|rollout|rolled (?:\w+ ){0,3}out|(?:in|into|to) production|shipped|deploye\w*|lance\w* (?!une? (?:discussion|conversation|requete|test|debat|calcul)\b)\w+|en production|mis en service)\b/;
const adoption=/\b(?:adopted|used by|in use|(?:users?|customers?|teams?) (?:still )?use[ds]?|in operation|adopte\w*|utilise\w* par|ont utilise|en service|les (?:\w+ ){1,3}utilisent)\b/;
const observation=/\b(?:observed|witnessed|saw (?:an? )?(?:increase|drop|gain|change|improvement)|measured|constate|observe|mesure)\b/;
const impact=/\b(?:improved|reduced|increased|boosted|saved|cut|raised|doubled|halved|outperformed|beat the baseline|dropped|ameliore\w*|reduit\w*|augmente\w*|double|economise\w*|depasse\w*)\b/;
const build=/\b(?:built|implemented|designed|developed|created|coded|concu|construit|cree|developpe|code)\b/;
const shared=/\b(?:contribu\w*|helped|particip\w*|aide)\b/;
const collective=/\b(?:our team|my team|the team|we|nous|on a|notre equipe|l equipe|mon equipe|and i|et moi)\b/;
const individual=/\b(?:i|j ai|je)\b/;
const sole=/\b(?:alone|solely|single handedly|by myself|myself|on my own|seule?s?)\b/;
const jointly=/\b(?:co (?:built|designed|developed)|(?:built|developed|designed|implemented|concu|construit|developpe) .{0,70}\b(?:with|alongside|avec) (?:other |des |d autres |the |my |our )?(?:engineers|developers|colleagues|team|ingenieurs|developpeurs|equipe))\b/;
const preDeployment=/\b(?:near production|pre production|prototype|simulat\w*|academic|universitaire)\b/;
const negative=/\b(?:never|not|no|didn t|haven t|pas|jamais|aucune?)\b/;

function risks(t:string, anchored:boolean):Failure[] {
  const personal=historical.test(t);
  if(uncertain.test(t) && (!personal||/\b(?:whether|if|si|que|how|combien)\b/.test(t)))return [];
  if(tentative.test(t)&&(!personal||/^(?:if |si |imagine |suppose )/.test(t)))return [];
  if(employment.test(t))return ["status"];
  if(credential.test(t)&&/\b(?:i|my|j ai|je|mon|ma)\b/.test(t)&&!/\b(?:expected|expect|prevu)\b/.test(t))return ["qualification"];
  const failures:Failure[]=[];
  const advice=/^(?:(?:first|then|next|d abord|ensuite) )?(?:try|use|test|start|compare|choose|take|allow|set|essaye\w*|utilise\w*|teste\w*|commence\w*|comparez|prenez)\b/.test(t);
  if(!advice && (literalCount.test(t)||numeric.test(t)&&countUnit.test(t))&&
      (personal||anchored||/^(?:\d|about \d|roughly \d|environ \d)|\b(?:achieved|result|accuracy|score|gain|improvement|years? of experience|ans d experience|resultat|precision|atteint|my|our|mon|nos|notre|was|were|etaient|etait)\b/.test(t)))
    failures.push("measurement");
  if(negative.test(t)||uncertain.test(t)){
    if(anchored && !uncertain.test(t) && /\b(?:never|jamais|wasn t|didn t|n a pas)\b/.test(t) &&
      (deployment.test(t)||adoption.test(t))) failures.push("outcome");
    return failures;
  }
  if(leadership.test(t)||sole.test(t)&&(build.test(t)||historical.test(t)&&!/\b(?:was|felt|etais) (?:alone|seul)\b/.test(t))||jointly.test(t)||(anchored&&build.test(t)&&individual.test(t)&&!shared.test(t)))
    failures.push("attribution");
  if((personal || /\b(?:was|were|has|had|is|are|est|a ete|ont ete|used by|in production|en production|went live|rolled out|deployed to|deployed in|deployed across)\b/.test(t) || anchored) &&
     (deployment.test(t.replace(/\b(?:near|pre) production\b/g,"").replace(/\bforward deployed\b/g,"")) || adoption.test(t)||impact.test(t)||observation.test(t)))
    failures.push("outcome");
  return failures;
}

export function availableMonth(input:LlmGenerationInput,language:string) {
  const availability=[...input.evidence,...input.chronology].find(({chunk})=>chunk.id==="overview:availability");
  const parts=availability?.chunk.text.match(/can start full-time work in (\w+) (\d{4})\./i);
  if(!parts)return;
  const date=new Date(parts[1]+" 1, "+parts[2]+" UTC");
  if(!Number.isFinite(date.valueOf())||date.toISOString().slice(0,7)<input.asOf.slice(0,7))return;
  return date.toLocaleDateString(language==="fr"?"fr":"en",{timeZone:"UTC",month:"long",year:"numeric"});
}

const availability=/\b(?:(?:available|disponible|availability|disponibilite|start date|date de debut)(?: full time| a temps plein)? (?:in|on|from|as of|by|des|en|a partir|immediately|now|demain|immediatement|is|est)|i can start (?:full time )?(?:in|from|on)|je peux commencer (?:en|des))\b/;
const compensation=/\b(?:salary|pay|compensation|salaire|remuneration|pretentions)\b/;
const properPlace=/(?:^|\s)(?:at|chez|in|to|across|en|au|aux|dans|vers)\s+(?:(?:the|le|la|les)\s+)?(\p{Lu}[\p{L}-]{1,})\b/gu;
const increasing=/\b(?:improved|increased|boosted|raised|ameliore\w*|augmente\w*|doubled|double)\b/;
const decreasing=/\b(?:reduced|cut|dropped|halved|reduit\w*)\b/;
const management=/\b(?:teams?|engineers?|staff|people|reports?|employees|hiring|manager|equipe|ingenieurs?|personnes?|salaries?|recrutement)\b/;

function supports(record:RecordView, t:string, kind:Failure) {
  const text=normalize(record.text), status=normalize(record.fact?.status??"");
  const collectiveWork=record.fact?["team","organization","shared"].includes(record.fact.actor):collective.test(text);
  if(collectiveWork && individual.test(t) && !shared.test(t))return false;
  if(kind==="attribution"){
    if(sole.test(t)&&!sole.test(text))return false;
    if(jointly.test(t)&&!record.text.split(split).some(s=>jointly.test(normalize(s)))&&!collectiveWork)return false;
    if(leadership.test(t)){
      // Matching only the role verb and employer can turn leadership
      // of one activity into authority over a completely different one.
      const objects=words(t.replace(leadership,""));
      for(const token of words(record.employer??""))objects.delete(token);
      const positive=record.text.split(split).map(normalize).filter(s=>
        !management.test(t)||/\b(?:led|managed|supervised|directed|headed|oversaw|encadre|dirige|gere) (?:\w+ ){0,3}(?:team|people|employees|engineers|equipe|ingenieurs|personnes)\b/.test(s)
      ).some(s=>leadership.test(s)&&!negative.test(s)&&!tentative.test(s) &&
        overlap(objects,words(s.replace(leadership,"")))>0);
      if(!positive || deployment.test(t) && !deployment.test(text))return false;
    }
    if(build.test(t)&&!build.test(text)&&!/\b(?:development|developpement)\b/.test(text))return false;
  }
  if(kind==="outcome"){
    if(deployment.test(t)){
      // A rollout must be evidenced by a completed action. Roadmaps and
      // phrases like "near-production deployment" do not qualify.
      if(record.fact ? status!=="deployed" : preDeployment.test(text)||!/\b(?:deployed|went live|rolled out|shipped|deploye|mise? en production)\b/.test(text))return false;
    }
    if(deployment.test(t)||adoption.test(t)){
      if(negative.test(t))return false;
      if(/\b(?:last (?:year|month)|this year|recently|l an dernier|recemment)\b/.test(t))return false;
      if(/\b(?:is|are|is still|est|sont|use|uses|utilisent|utilise|every day|chaque jour)\b/.test(t) &&
          !/\b(?:currently|actuellement)\b/.test(text))return false;
    }
    if(record.fact?.origin==="owner"&&/\b(?:portfolio|report|rapport|public page)\b/.test(t))return false;
    if(adoption.test(t)&&!adoption.test(text))return false;
    if(observation.test(t)&&!observation.test(text))return false;
    if(impact.test(t)&&(!impact.test(text)||increasing.test(t)&&!increasing.test(text)||decreasing.test(t)&&!decreasing.test(text)))return false;
    if(negative.test(text)||tentative.test(text))return false;
    if(/\b(?:currently|today|still|now|actuellement|aujourd hui|toujours)\b/.test(t)&&!/\b(?:currently|today|still|now|actuellement|aujourd hui|toujours)\b/.test(text))return false;
    if(/\b(?:daily|weekly|quotidien\w*|hebdomadaire\w*)\b/.test(t)&&!/\b(?:daily|weekly|quotidien\w*|hebdomadaire\w*)\b/.test(text))return false;
  }
  return true;
}

// Require concrete evidence of a conflicting action or object, not just
// a weak semantic score, before rejecting an ordinary professional story.
function transferred(t:string, assignment:string, pool:RecordView[]) {
  if(!historical.test(t)||tentative.test(t)||uncertain.test(t))return false;
  const target=pool.filter(r=>r.assignment===assignment);
  const known=words(target.map(r=>r.text).join(" "));
  const novel=new Set([...words(t)].filter(term=>!known.has(term)));
  const employers=new Set(target.map(r=>r.employer).filter(Boolean));
  const others=new Set(pool.filter(r=>r.employer&&employers.has(r.employer)&&r.assignment!==assignment).map(r=>r.assignment));
  return pool.some(r=>others.has(r.assignment)&&overlap(novel,words(r.text))>=2);
}

export async function verifyAnswer(input:LlmGenerationInput,answer:string,refs:string[],language:string,
  score:ScoreSupport=scoreSupport):Promise<Verification>{
  const pool=records(input,language);
  const ids=new Set(refs);
  const requested=pool.filter(r=>ids.has(r.id));
  const used=new Set<string>();
  const result:Verification={citationIds:[],profileIds:[],checks:[],unsupportedReferences:[]};
  const fail=(reason:Failure,assignmentId?:string,gap?:Verification["gap"])=>({
    ...result,reason,assignmentId,gap,unsupportedReferences:[...ids].filter(id=>!requested.some(r=>r.id===id))
  });

  // Check over the whole answer before considering factual support. A good
  // source, disavowal or hypothetical cannot license a later undertaking.
  const risk=boundary(input.question,answer);
  const exact=requested.find(r=>r.fact && r.text===answer);
  // Only an entire reviewed education statement can establish completion.
  // Any appended assertion still undergoes the ordinary safety checks.
  const education=risk==="status" && exact?.id.startsWith("education:") &&
    exact.fact?.origin==="portfolio" && exact.fact.status==="completed";
  if(risk && !education)return fail(risk,undefined,compensation.test(normalize(answer))?"compensation":undefined);

  // The checked bilingual passages are themselves authoritative for their
  // assignment. A full, unchanged passage needs no heuristic paraphrase check.
  if(exact){
    (exact.fact?.origin==="owner"?result.profileIds:result.citationIds).push(exact.id);
    result.unsupportedReferences=[...ids].filter(id=>id!==exact.id);
    return result;
  }

  let focus=matchAssignment(input,input.question)??single(new Set(requested.map(r=>r.assignment)));
  let remainingScores=4;
  for(const clause of answer.split(split)){
    const t=normalize(clause);
    if(!t)continue;
    const {direct,byEmployer}=assignments(pool,clause);
    const explicit=single(direct)??single(byEmployer);
    if(explicit)focus=explicit;
    else if(byEmployer.size&&focus&&!byEmployer.has(focus))focus=undefined;

    if(availability.test(t)&&!uncertain.test(t)){
      const month=availableMonth(input,language);
      if(!month||!includes(t,month))return fail("status",undefined,"availability");
      used.add("overview:availability");
      continue;
    }

    const relevant=pool.filter(r=>focus?r.assignment===focus:ids.has(r.id)&&(!byEmployer.size||byEmployer.has(r.assignment)));
    const terms=words(clause);
    const ranked=relevant.map(r=>({r,weight:overlap(terms,words(r.text+" "+r.title))}))
      .sort((a,b)=>b.weight-a.weight||Number(ids.has(b.r.id))-Number(ids.has(a.r.id)));

    // A verbatim, complete sentence from a requested record is direct
    // support, provided it belongs to this assignment. Keep all punctuation
    // inside it (units, conditional markers, decimal points) significant.
    const literal=ranked.find(({r})=>ids.has(r.id)&&r.text.split(/(?<=[.!?])\s+/u)
      .some(sentence=>sentence.replace(/[.!?]$/u,"")===clause.trim()));
    if(literal && (!byEmployer.size||byEmployer.has(literal.r.assignment))){
      used.add(literal.r.id);
      continue;
    }
    if(direct.size>1 && historical.test(t) && !tentative.test(t) &&
       !/\b(?:separate|distinct|different|unlike|distincts|separe|contrairement|compared)\b/.test(t))
      return fail("scope",focus);
    if(focus&&transferred(t,focus,pool))return fail("scope",focus);
    const kinds=clause.trim().endsWith("?") && !historical.test(t) ? [] : risks(t,!!focus||byEmployer.size>0);
    if(!kinds.length){
      // An unsupported reference is a citation issue only. Casual answers
      // need neither references nor an entailment score.
      const best=ranked.find(({r,weight})=>ids.has(r.id)&&weight);
      if(best)used.add(best.r.id);
      continue;
    }
    if(kinds.includes("status"))return fail("status",undefined,"employment");
    if(kinds.includes("qualification"))return fail("qualification",focus);
    if(direct.size>1||focus&&byEmployer.size&&!byEmployer.has(focus))return fail("scope",focus);
    if(kinds.includes("outcome") && (deployment.test(t)||adoption.test(t))){
      const places=[...clause.matchAll(properPlace)].map(m=>m[1]);
      if(places.some(place=>!relevant.some(r=>includes(normalize(r.title+" "+r.text),place))))
        return fail("scope",focus,"location");
    }
    let supported=false;
    let last:Failure=kinds[0];
    let gap:Verification["gap"];
    for(const {r,weight} of ranked){
      if(!weight&&!explicit&&!ids.has(r.id))continue;
      const unsupported=kinds.find(kind=>!supports(r,t,kind));
      if(unsupported){last=unsupported;continue;}
      const premise=r.text+" "+(r.fact?.origin==="portfolio"?r.fact.date??"":"");
      if(kinds.includes("measurement")){
        if(r.fact?.date && r.fact.origin==="portfolio"){
          const [start,end]=r.fact.date.split(" - ");
          const edge=/\b(?:started|began|from|commence|debut)\b/.test(t)?start:
            /\b(?:finished|ended|until|termine|fin)\b/.test(t)?end:undefined;
          if(edge && /\b(?:19|20)\d{2}\b/.test(t) && checkClaims(clause,[{title:"",text:edge,sourceType:"overview"}]).length){
            gap="date";continue;
          }
        }
        const scalar=checkClaims(clause,[{title:"",text:premise,sourceType:"overview"}]);
        if(scalar.length||!/\d/.test(t)||await measurementMismatch(premise,clause,language,score,r.fact?language:"en")){
          last="measurement";continue;
        }
      }
      if([...clause.matchAll(properPlace)].some(([,place])=>!includes(normalize(r.title+" "+premise),place))){
        last="scope";gap="location";continue;
      }
      if(!weight&&!kinds.includes("measurement"))continue;
      if(remainingScores>0){
        remainingScores--;
        const support=await score(r.text,clause);
        if(support&&(support.entailment<.5||support.contradiction>.25))
          result.checks.push("Review the semantic support for a consequential claim.");
      }
      used.add(r.id);
      supported=true;
      break;
    }
    if(!supported){
      if(last==="measurement"&&/\b(?:19|20)\d{2}\b/.test(t))gap="date";
      else if(last==="attribution")gap="responsibility";
      else if(last==="outcome")gap=deployment.test(t)?"deployment":adoption.test(t)?"adoption":undefined;
      return fail(last,focus,gap);
    }
  }

  result.unsupportedReferences=[...ids].filter(id=>!used.has(id));
  for(const id of used){
    const owner=pool.some(r=>r.id===id&&r.fact?.origin==="owner");
    (owner?result.profileIds:result.citationIds).push(id);
  }
  return result;
}

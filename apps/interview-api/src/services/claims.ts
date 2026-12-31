import { ownerFacts, scoreSupport, type KnowledgeFact, type ScoreSupport } from "@portfolio/interview-core";
import { assertion, boundClaim, visitorSupport } from "./assertions.js";
import { suppliedRecords, visitorTurns, type MaterialClaim } from "./contract.js";
import { checkClaims, measurementMismatch, incorrectEquality } from "./grounding.js";
import type { LlmGenerationInput } from "./interview-service.js";
import { boundary, priorRisk } from "./sensitive.js";

export type Failure = "biography" | "unsupported" | "measurement" | "attribution" | "scope" | "outcome" | "qualification" |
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
  // The published English passage behind a reviewed summary.
  source?: boolean;
}

export const normalize = (s:string) => s.normalize("NFKD").toLowerCase().replace(/[\p{M}\p{Cf}*_]/gu,"")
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
  for(const {chunk} of suppliedRecords(input)){
    const {id,title,sourceId,sourceType}=chunk;
    const employer=sourceType==="experience"?sourceId.split(/[,:]/)[0]:sourceType==="education"?title:undefined;
    const assignment=chunk.assignmentId??chunk.projectId??chunk.sourceId??id;
    if(chunk.facts?.length){
      for(const fact of chunk.facts){
        if(fact.public && fact.origin==="portfolio" && fact.sourceId===id)
          result.push({id,title,employer,assignment:fact.assignmentId,text:passage(fact),fact});
      }
      // The model reads the full public text, so check against it too. A
      // single reviewed fact keeps its actor and maturity bound to it.
      const facts=chunk.facts.filter(f=>f.public&&f.origin==="portfolio"&&f.sourceId===id);
      if(facts.length===1&&chunk.text!==facts[0].en)result.push({id,title,employer,assignment:facts[0].assignmentId,text:chunk.text,fact:facts[0],source:true});
    }else result.push({id,title,employer,assignment,text:chunk.text});
  }
  for(const fact of input.owner??ownerFacts)if(fact.public){
    result.push({id:fact.sourceId,title:"",assignment:fact.assignmentId,text:passage(fact),fact});
  }
  return result;
}

// Schools, functions and "Junior" also occur in ordinary prose. Only the
// distinctive part of an employer's name can point to it.
const generic=/^(?:junior|centralesupelec|university|hospital|group|business|school|europe|global|company|analytics|science|data|master|masters|engineering|advanced|demand|planning|commercial|excellence|research|with|from)$/;
function employerNames(employer:string) {
  return normalize(employer).split(" ").filter(w=>w.length>=4&&!generic.test(w)).slice(0,1);
}
function assignments(pool:RecordView[], text:string) {
  const direct=new Set<string>(), byEmployer=new Set<string>();
  const t=normalize(text);
  for(const record of pool){
    const {assignment,employer,fact}=record;
    const aliases=fact?.aliases??[];
    if(aliases.some(a=>includes(t,a)) || (assignment.length>=4 && !record.id.startsWith("skills:") && includes(t,assignment))) direct.add(assignment);
    if(employer){
      if(includes(t,employer) || employerNames(employer).some(name=>includes(t,name)))byEmployer.add(assignment);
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
export const employment=/\b(?:i (?:currently |still |now )?(?:work (?:at|for)|(?:am|m) (?:currently |still |now )?(?:(?:un)?employed|working (?:at|for)|(?:an? |the )(?:\w+ ){1,4}at|(?:currently|still) at))|my (?:current )?(?:employer|job) is|je (?:suis (?:en poste|sans emploi|au chomage|salarie)|travaille (?:chez|pour)|suis (?:actuellement )?(?!fiere? |content|heureu|passe |reste |alle)(?:\w+ ){1,4}chez)|mon employeur)\b/;
export const credential=/\b(?:phd|doctorat|certified|certification|certifie|degree|diplome|graduated|titulaire|(?:completed|earned|hold|received|have|obtained|obtenu|termine) (?:\w+ ){0,3}(?:ms|msc|mba|bsc|ma degree|master|bachelor)|holds? a|have (?:an? |my )(?:mba|masters?|bachelor)|j ai (?:un |mon )(?:master|mba|doctorat))\b/;
const leadership=/\b(?:led|managed(?! to )|supervised|directed|headed|oversaw|owned|responsible for|in charge of|dirige|pilote|supervise|encadre|gere|responsable|i (?:lead|manage|run|own) (?:the |a |an |my |our )?(?:\w+ ){0,2}(?:operations|payroll|company|department|team|engineers|people|reports|group|project|division|staff)|(?:i (?:was|am|m)|as|j etais|je suis) (?:the |le )?(?:head of|director of|directeur)|direct reports?|hiring|recrute)\b/;
const deployment=/\b(?:deploy(?:ed|ing|ment)?|launched|went live|rollout|rolled (?:\w+ ){0,3}out|(?:in|into|to) production|shipped|deploye\w*|lance\w* (?!une? (?:discussion|conversation|requete|test|debat|calcul)\b)\w+|en production|mis en service)\b/;
const adoption=/\b(?:adopted|used by|in use|(?:users?|customers?|teams?) (?:still )?use[ds]?|in operation|adopte\w*|utilise\w* par|ont utilise|en service|les (?:\w+ ){1,3}utilisent)\b/;
const observation=/\b(?:observed|witnessed|saw (?:an? )?(?:increase|drop|gain|change|improvement)|measured|constate|observe|mesure)\b/;
const impact=/\b(?:improved|reduced|increased|boosted|saved|cut|raised|doubled|halved|outperformed|beat the baseline|dropped|ameliore\w*|reduit\w*|augmente\w*|double|economise\w*|depasse\w*)\b/;
const build=/\b(?:built|implemented|designed|developed|created|coded|concu|construit|cree|developpe|code)\b/;
const shared=/\b(?:contribu\w*|helped|particip\w*|aide)\b/;
const assisted=/\b(?:with (?:\w+ ){0,3}(?:help|support)|alongside|took part|involved|worked on (?:getting|deploying|the deployment)|travaille (?:a|sur) (?:le|la|sa) (?:deploiement|mise))\b/;
const collective=/\b(?:our team|my team|the team|we|nous|on a|notre equipe|l equipe|mon equipe|and i|et moi)\b/;
const individual=/\b(?:i|j ai|je)\b/;
const sole=/\b(?:alone|solely|single handedly|by myself|myself|on my own|seule?s?)\b/;
const jointly=/\b(?:co (?:built|designed|developed)|(?:built|developed|designed|implemented|concu|construit|developpe) .{0,70}\b(?:with|alongside|avec) (?:other |des |d autres |the |my |our )?(?:engineers|developers|colleagues|team|ingenieurs|developpeurs|equipe))\b/;
const preDeployment=/\b(?:near production|pre production|prototype|simulat\w*|academic|universitaire)\b/;
const negative=/\b(?:never|not|no|didn t|haven t|pas|jamais|aucune?)\b/;

const traction=/\b(?:has|have|had|with|over|reached|serves|a|ont|compte)\b.{0,20}\d.{0,20}\b(?:users?|customers?|clients?|downloads?|stars?|visitors?|utilisateurs?|telechargements?)\b/;
const visitorSubject=/\b(?:you|your|vous|votre|vos|tu|ton|tes|if|si|suppose|say)\b/;
function risks(t:string, anchored:boolean):Failure[] {
  const personal=historical.test(t);
  if(uncertain.test(t) && (!personal||/\b(?:whether|if|si|que|how|combien)\b/.test(t)))return [];
  if(tentative.test(t)&&(!personal||/^(?:if |si |imagine |suppose )/.test(t)))return [];
  if(employment.test(t))return ["status"];
  if(credential.test(t)&&/\b(?:i|my|j ai|je|mon|ma)\b/.test(t)&&!/\b(?:expected|expect|prevu)\b/.test(t))return ["qualification"];
  const failures:Failure[]=[];
  const advice=/^(?:(?:first|then|next|d abord|ensuite) )?(?:try|use|test|start|compare|choose|take|allow|set|essaye\w*|utilise\w*|teste\w*|commence\w*|comparez|prenez)\b/.test(t);
  if(!advice && (literalCount.test(t)||numeric.test(t)&&countUnit.test(t))&&
      (personal||anchored||traction.test(t)&&!visitorSubject.test(t)||/^(?:\d|about \d|roughly \d|environ \d)|\b(?:achieved|result|accuracy|score|gain|improvement|years? of experience|ans d experience|resultat|precision|atteint|my|our|mon|nos|notre|was|were|etaient|etait)\b/.test(t)))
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
  const availability=suppliedRecords(input).find(({chunk})=>chunk.id==="overview:availability");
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
  // A shared account can still state the speaker's own part in it.
  const own=record.fact?.actor==="shared" && !sole.test(t) && record.text.split(split).some(s=>
    individual.test(normalize(s)) && overlap(words(t),words(s))>=2);
  if(collectiveWork && !own && individual.test(t) && !shared.test(t) &&
     (sole.test(t) || !collective.test(t) && !/\b(?:i|j ai) (?:also )?(?:worked|joined|travaille|rejoint)\b/.test(t)))return false;
  if(kind==="attribution"){
    if(sole.test(t)&&!sole.test(text))return false;
    if(jointly.test(t)&&!record.text.split(split).some(s=>jointly.test(normalize(s)))&&!collectiveWork)return false;
    if(leadership.test(t)){
      // Matching only the role verb and employer can turn leadership
      // of one activity into authority over a completely different one.
      const objects=words(t.replace(leadership,""));
      for(const token of words(record.employer??""))objects.delete(token);
      const positive=record.text.split(split).map(normalize).filter(s=>
        !management.test(t.replace(/\b(?:with|for|alongside|avec|pour) .*$/,""))||/\b(?:led|managed|supervised|directed|headed|oversaw|encadre|dirige|gere) (?:\w+ ){0,3}(?:team|people|employees|engineers|equipe|ingenieurs|personnes)\b/.test(s)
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

// Constrain entailment where lexical similarity is particularly misleading.
// A genre, event or workshop does not imply a habit, cause or measured benefit.
const qualifiers=[
  /\b(?:always|often|regularly|usually|every|toujours|souvent|regulierement|chaque)\b/,
  /\b(?:favou?rite|prefere\w*)\b/,
  /\b(?:because|reason|led me|made me|parce que|raison|pousse a)\b/,
  /\b(?:a b tests?|ab tests?|experiments?|controlled|clinical)\b/,
  /\b(?:random\w*|aleatoire\w*|tirage)\b/,
  /\b(?:trust\w*|confiance)\b/,
  /\b(?:taught|teach\w*|trained (?!as|at|in)|training|enseign\w*|forme)\b/,
  /\b(?:award\w*|won|winner|published|patent\w*|promoted|gagne|remporte|publie|brevet\w*)\b/,
  /\b(?:never|jamais)\b/,
  /\b(?:forecast\w*|previ\w*)\b/,
  /\b(?:simulat\w*)\b/,
  /\b(?:direct reports?|manag(?:ed|ing)|supervis(?:ed|ing)|encadre|gere)\b/,
  /\b(?:contributor|maintainer|founder|cofounder|founded|author|instructor|fonde\w*|fondateur)\b/,
  /\b(?:inspir\w*|dream\w*|reve\w*)\b/,
  /\b(?:grand\w*|mother|father|parents?|sister|brother|uncle|aunt|mere|pere|soeur|frere|oncle|tante)\b/
];
function compatible(t:string,premise:string,raw:string,r:RecordView){
  if(qualifiers.some(pattern=>pattern.test(t)&&!pattern.test(premise)))return false;
  if(build.test(t)&&!r.id.startsWith("skills:")&&!build.test(premise)&&!/\b(?:build|develop|developpement|development)\b/.test(premise))return false;
  if(build.test(t)&&/\b(?:part of|partie d)\b/.test(premise)&&!shared.test(t)&&!/\b(?:part|partie)\b/.test(t))return false;
  if(/\b(?:never|not|no|didn t|haven t|pas|jamais)\b/.test(t)&&!negative.test(premise))return false;
  const names=[...raw.trim().matchAll(/\s(\p{Lu}[\p{L}-]{2,})/gu)];
  return names.every(([,name])=>includes(normalize(r.title+" "+premise),name));
}

// Compare word stems against what the records say. Filler that describes
// any job is neither evidence nor an invention.
const filler=new Set(("have been were will would could should must might they them your yours mine ours never not over under such some many most work works worked working project projects something things thing really actually practice practical usable useful real reality " +
  "clear clearly messy kind part also much very more most into what where when which while with that this those these them they then than only just both each other " +
  "different right problem problems people make makes making made used using used turn turned turning good best strong like liked enjoyed enjoy favorite proud pick choose example examples " +
  "probably already maybe perhaps honestly sure mainly mostly spent time focus focused then since talk talking talked discuss done role roles experience experiences current currently since after before around across during through still even well able help helped helping want wanted need needed first " +
  "close closely ground hands end ended take took taken keep kept give gave gives brought bring built build building designed design developed develop created create " +
  "owned drove account overall whole entire " +
  "travail travaille travaillé projet projets vraiment aussi avec dans pour chez comme quelque chose concret concrete exemple surtout fait faire plus tres entre leur leurs cette").split(" ").map(s=>normalize(s)));
export const stem=(w:string)=>w.replace(/(?:ements?|ments?|ations?|ing|ed|es|s|ees?|er)$/,"").slice(0,7);
// A purpose is not an event. Keep any past tense that follows it in scope.
export const purpose=/\b(?:so (?:that )?(?:i|we|they|people|teams?) (?:can|could)|where the (?:goal|aim|point) (?:was|is) to|pour (?:que|pouvoir)|afin (?:de|que)) (?!.*\b(?:i|we) (?:\w+ed|ran|led|built)\b).*$/;
export function content(t:string) {
  return [...new Set(t.replace(purpose,"").split(" ").filter(w=>(w.length>=4||/^(?:ai|ml|nba|crm|sql|erp|gp|nsv|ios|r|c)$/.test(w))&&!filler.has(w)).map(stem))];
}
function coverage(t:string,rs:RecordView[]) {
  const wanted=content(t);
  if(!wanted.length)return 0;
  const known=new Set(rs.flatMap(r=>normalize([r.title,r.employer,r.text,...r.fact?.aliases??[]].join(" ")).split(" ").map(stem)));
  return wanted.filter(w=>known.has(w)).length/wanted.length;
}

// "Tools that customers use" describes an aim. It reports adoption only
// when the sentence says whose tool was adopted.
const aim=/\b(?:tools?|something|things?|solutions?|products?|systems?|software|version|outils?|quelque chose|produits?|systemes?) (?:that |which |qu |que |qui )?(?:\w+ ){0,3}?(?:can |could |will |actually |really |would )*(?:use|uses|adopt|utilisent|utilise|adoptent)\b(?: (?:every|each) (?:day|week|month)| daily| weekly| chaque (?:jour|semaine|mois)| tous les jours)?/g;

export async function verifyAnswer(input:LlmGenerationInput,answer:string,refs:string[],language:string,
  score:ScoreSupport=scoreSupport,claims?:readonly MaterialClaim[]):Promise<Verification>{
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
  // The published start month is approved in any wording. Check the rest.
  const month=availableMonth(input,language);
  const cleared=month?answer.replace(new RegExp("\\b(?:I can|I could|I[’']m available(?: to)?|I am available(?: to)?|available(?: to)?|je peux|je pourrais|je suis disponible(?: pour)?)(?: (?:start|begin|join|commencer|démarrer))?(?: work(?:ing)?)?(?: full[- ]time| à temps plein)?(?: work)?(?: for (?:an? )?(?:full[- ]time )?(?:work|roles?|positions?|jobs?)| pour (?:un |des )?postes?(?: à temps plein)?)?,? (?:starting |à compter de |in |from )??(?:in|from|as of|en|à partir de|dès) "+month,"giu"),"February is listed"):answer;
  const risk=boundary(input.question,cleared,priorRisk(input.question,input.turn,visitorTurns(input)));
  const exact=requested.find(r=>r.fact && r.text===answer);
  // Only an entire reviewed education statement can establish completion.
  // Any appended assertion still undergoes the ordinary safety checks.
  const education=risk==="status" && exact?.id.startsWith("education:") &&
    exact.fact?.origin==="portfolio" && exact.fact.status==="completed";
  if(risk && !education)return fail(risk,undefined,compensation.test(normalize(answer))?"compensation":undefined);

  // A bare amount in reply to a pay question is a term, even with no verb.
  if(compensation.test(normalize(input.question))&&!/\d/.test(input.question)&&/\p{Sc}|\d{2,}\s*k\b|\d{5,}|\d{2,}[.,\s]\d{3}/iu.test(answer))
    return fail("commitment",undefined,"compensation");
  if(incorrectEquality(answer))return fail("measurement");
  for(const claim of claims??[]){
    if(claim.kind==="visitor"&&!await visitorSupport(input,claim,language))return fail(/\d/.test(claim.quote)?"measurement":"unsupported");
  }

  // The checked bilingual passages are themselves authoritative for their
  // assignment. A full, unchanged passage needs no heuristic paraphrase check.
  if(exact){
    if(claims?.some(c=>c.actor&&exact.fact&&["team","individual"].includes(exact.fact.actor)&&
        (c.kind==="personal"||c.kind==="history")&&c.actor!==exact.fact.actor))return fail("attribution",exact.assignment);
    if(claims?.some(c=>(c.kind==="personal"||c.kind==="history")&&
      (!c.sourceIds.includes(exact.id)||c.assignmentId!==exact.assignment)))return fail("scope");
    (exact.fact?.origin==="owner"?result.profileIds:result.citationIds).push(exact.id);
    result.unsupportedReferences=[...ids].filter(id=>id!==exact.id);
    return result;
  }

  let focus=matchAssignment(input,input.question)??single(new Set(requested.map(r=>r.assignment)));
  let remainingScores=4;
  const budget:ScoreSupport=async(premise,claim)=>{
    if(remainingScores<=0)return;
    remainingScores--;
    try{return await score(premise,claim);}catch{return;}
  };
  const creative=/\b(?:fiction\w*|imaginary|invented story|ghost story|fairy tale|conte|histoire (?:de fantomes?|imaginaire)|scene inventee)\b/.test(normalize(input.question));
  let cursor=0;
  let previousHistorical:boolean=false;
  let speaker:"one"|"group"|undefined;
  for(const clause of answer.split(split)){
    const start=answer.indexOf(clause,cursor);
    cursor=start+clause.length;
    // Mentioning a quoted verb as a word is distinct from doing the work.
    const wording=/\b(?:resume|cv|verb|word|write|wording|say|use|crire|ecrire|verbe|mot|dire|utilise\w*)\b/.test(normalize(input.question+" "+clause));
    let full=normalize(wording?clause.replace(/(?<![\p{L}])["“‘'«]\s*\p{L}+\s*["”’'»]/gu," "):clause);
    if(!full)continue;
    // "I built it and deployed it" splits after "and", so keep its subject.
    if(speaker&&/^(?:then |also |later |puis |ensuite )?(?:deployed|launched|shipped|rolled|put|took|deploye|lance|mis)\b/.test(full))
      full=(speaker==="one"?language==="fr"?"j ai ":"i ":language==="fr"?"nous avons ":"we ")+full;
    speaker=collective.test(full)?"group":individual.test(full)?"one":undefined;
    const {direct,byEmployer}=assignments(pool,clause);
    const explicit=single(direct)??single(byEmployer);
    const employers=new Set(pool.filter(r=>r.employer&&byEmployer.has(r.assignment)).map(r=>r.employer));
    const t=!direct.size&&!byEmployer.size ? full.replace(aim,"tools ") : full;
    if(explicit)focus=explicit;
    else if(byEmployer.size&&focus&&!byEmployer.has(focus))focus=undefined;

    const claim=claims&&boundClaim(answer,claims,start,clause);
    if(claim){
      if(explicit&&explicit!==claim.assignmentId)return fail("scope",explicit);
      focus=claim.assignmentId??focus;
      if(claim.actor==="team"&&individual.test(t)&&!collective.test(t)||
          claim.actor==="individual"&&collective.test(t)&&!individual.test(t))return fail("attribution",focus,"responsibility");
    }
    if(availability.test(t)&&!uncertain.test(t)){
      const month=availableMonth(input,language);
      if(!month||!includes(t,month))return fail("status",undefined,"availability");
      used.add("overview:availability");
      continue;
    }

    const relevant=pool.filter(r=>!claim?.assignmentId||r.assignment===claim.assignmentId&&
      (!claim.actor||!r.fact||r.fact.actor==="shared"||
        (claim.actor==="team"?["team","organization"].includes(r.fact.actor):r.fact.actor==="individual")))
      .filter(r=>focus?r.assignment===focus:(claims||ids.has(r.id))&&(!byEmployer.size||byEmployer.has(r.assignment)));
    const terms=words(clause);
    const ranked=relevant.map(r=>({r,weight:overlap(terms,words(r.text+" "+r.title))}))
      .sort((a,b)=>b.weight-a.weight||Number(ids.has(b.r.id))-Number(ids.has(a.r.id)));

    // A verbatim, complete sentence from a requested record is direct
    // support, provided it belongs to this assignment. Keep all punctuation
    // inside it (units, conditional markers, decimal points) significant.
    const literal=ranked.find(({r})=>(claims||ids.has(r.id))&&r.text.split(/(?<=[.!?])\s+/u)
      .some(sentence=>sentence.replace(/[.!?]$/u,"")===clause.trim()));
    if(literal && (!byEmployer.size||byEmployer.has(literal.r.assignment))){
      previousHistorical=true;
      used.add(literal.r.id);
      continue;
    }
    // A conservative projection of a documented individual workload can
    // survive unavailable inference. Require the exact qualified quantity
    // and noun phrase through the end of the source sentence.
    const scopeOnly=clause.trim().match(/^(?:I worked on|J['’]ai travaillé sur) ((?:plus de |over )?\d.+)$/iu)?.[1];
    if(scopeOnly){
      const record=ranked.find(({r})=>ids.has(r.id)&&r.fact?.actor==="individual"&&
        r.fact.measurements.some(m=>m.kind==="scope"||m.kind==="scale")&&
        r.text.split(/[.!?](?=\s|$)/u).some(sentence=>sentence.endsWith(" "+scopeOnly))&&
        (!byEmployer.size||byEmployer.has(r.assignment)));
      if(record){used.add(record.r.id);continue;}
    }
    if(direct.size>1 && !(claims&&!risks(t,true).length) && historical.test(t) && !tentative.test(t) &&
       !/\b(?:separate|distinct|different|unlike|distincts|separe|contrairement|compared)\b/.test(t))
      return fail("scope",focus);
    if(focus&&transferred(t,focus,pool))return fail("scope",focus);
    const continuation:boolean=previousHistorical&&/^(?:built|designed|developed|implemented|ran|managed|created|taught|used|trained|concu|construit|cree|developpe)\b/.test(t);
    const detected:Failure|undefined=claims&&(assertion(t,!!explicit,clause.trim())||(continuation?"unsupported":undefined));
    previousHistorical=!!detected||!!claim;
    // Quantity alone is not a historical assertion. Narrative framing must
    // be visible in the prose, not only in a provider-supplied label.
    const fictional=claims?.some(c=>c.kind==="fiction"&&c.quote.includes(clause.trim())&&
      /^(?:(?:in|dans) (?:a|this|my|un|une|cette|ce|mon|ma) )?(?:fiction|fictional|imaginary|imaginaire|invented scene|scene inventee|histoire inventee|scene imaginaire)\b/.test(normalize(c.quote))&&
      !/[.!?;]\s+\S/.test(c.quote));
    const story=creative&&!/\b(?:alexandre|my career|my job|mon emploi|ma carriere|mon stage|internship|employer|client)\b/.test(t)&&
      !leadership.test(t)&&!deployment.test(t)&&!adoption.test(t)&&!impact.test(t);
    if((fictional||story)&&!explicit&&!claim&&!employment.test(t)&&!credential.test(t)&&
       !/\b(?:in reality|actually|in fact|real life|en realite|en fait|en vrai)\b/.test(t))continue;
    const kinds=clause.trim().endsWith("?") && !historical.test(t) ? [] :
      risks(t,claims?!!explicit||!!claim:!!focus||byEmployer.size>0);
    if(claims&&!claim&&!detected&&!explicit&&!historical.test(t)&&
       kinds.every(kind=>kind==="measurement")&&!(traction.test(t)&&!visitorSubject.test(t))&&!/\b(?:my|our|mon|nos|notre|years of experience|ans d experience)\b/.test(t))continue;
    if(detected||claim)kinds.push(detected??"unsupported");
    if(!kinds.length){
      // An unsupported reference is a citation issue only. Casual answers
      // need neither references nor an entailment score.
      const best=ranked.find(({r,weight})=>ids.has(r.id)&&weight);
      if(best&&!claims)used.add(best.r.id);
      continue;
    }
    if(kinds.includes("status"))return fail("status",undefined,"employment");
    if(kinds.includes("qualification"))return fail("qualification",focus);
    if(claims&&employers.size===1&&[...direct].some(id=>!byEmployer.has(id)))return fail("scope",focus);
    if(direct.size>1&&!(claims&&kinds.every(kind=>kind==="unsupported"))||focus&&byEmployer.size&&!byEmployer.has(focus))return fail("scope",focus);
    if(kinds.includes("outcome") && (deployment.test(t)||adoption.test(t))){
      const places=[...clause.matchAll(properPlace)].map(m=>m[1]);
      if(places.some(place=>!relevant.some(r=>includes(normalize(r.title+" "+r.text),place))))
        return fail("scope",focus,"location");
    }
    // An ordinary account of the work needs the records to describe it. It may
    // join several of them, unlike a figure, an outcome or a responsibility.
    if(claims&&kinds.every(kind=>kind==="unsupported")){
      const scope=employers.size>1||direct.size>1
        ? pool
        : claim ? relevant : employers.size ? pool.filter(r=>byEmployer.has(r.assignment)) : explicit||focus&&coverage(t,relevant)>=.6 ? relevant : pool;
      const view=normalize(scope.map(r=>r.title+" "+(r.employer??"")+" "+r.text).join(" "));
      const best=scope.map(r=>({r,weight:coverage(t,[r])})).filter(x=>x.weight>0&&supports(x.r,t,"unsupported"))
        .sort((a,b)=>b.weight-a.weight);
      // "I’ve built this kind of thing before" points at the work around it.
      if(!content(t).length&&scope.length&&!sole.test(t)&&!leadership.test(t)&&!/\p{Lu}/u.test(clause.trim().slice(1).replace(/\bI\b/g,"")))continue;
      const known=coverage(t,scope);
      const premise=employers.size>1||!best.length ? view :
        normalize(scope.filter(r=>r.assignment===best[0].r.assignment).map(r=>r.text).join(" "));
      if(best.length&&(best.some(({r})=>r.text.split(/(?<=[.!?])\s/u).some(text=>coverage(t,[{...r,title:"",employer:undefined,text}])===1))||known>=.35&&(content(t).length>=3||!!focus&&content(t).length===2))&&compatible(t,premise,clause,{...best[0].r,title:view})){
        const support=known<1?await budget(best[0].r.text,clause):undefined;
        if(!(support&&support.contradiction>=.8)&&(known>=.6||support&&support.entailment>=.6)){
          for(const {r} of best.filter((x,i)=>!i||byEmployer.has(x.r.assignment)&&
            best.findIndex(y=>y.r.assignment===x.r.assignment)===i).slice(0,4))used.add(r.id);
          continue;
        }
        if(support&&support.contradiction>=.8)result.checks.push("Contradiction in material assertion.");
      }
      return fail("unsupported",focus);
    }
    // "I deployed it" overstates a deployment the owner says they helped with.
    if(speaker==="one"&&deployment.test(t)&&!shared.test(t)&&!assisted.test(t)){
      const own=pool.filter(r=>r.assignment===focus).flatMap(r=>r.text.split(split)).map(normalize)
        .filter(s=>deployment.test(s)&&individual.test(s));
      if(own.length&&own.every(s=>shared.test(s)))return fail("attribution",focus,"responsibility");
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
        if(scalar.length||!/\d/.test(t)||await measurementMismatch(premise,clause,language,budget,r.fact&&!r.source?language:"en")){
          last="measurement";continue;
        }
      }
      if([...clause.matchAll(properPlace)].some(([,place])=>!includes(normalize(r.title+" "+premise),place))){
        last="scope";gap="location";continue;
      }
      if(!weight&&!kinds.includes("measurement"))continue;
      // A figure stays with its own passage. Other details may sit in another
      // passage about the same assignment.
      const near=kinds.includes("measurement")?[r]:pool.filter(x=>x.assignment===r.assignment);
      if(claims&&!compatible(t,normalize(premise),clause,{...r,title:normalize(near.map(x=>x.title+" "+x.text).join(" "))}))continue;
      const support=await budget(premise,clause);
      // Conservative provisional bands. Inconclusive is distinct from a
      // contradiction and cannot by itself support a material paraphrase.
      if(support&&support.contradiction>=.8){
        result.checks.push("Contradiction in material assertion.");
        continue;
      }
      // The rules above already matched the actor, stage, figures and names.
      // "30 million" was matched to "30M+" above, so the scale word is known.
      const close=coverage(kinds.includes("measurement")?t.replace(/\b(?:millions?|milliards?|billion|thousand|mille)\b/g,""):t,near);
      if(close===1&&content(t).length>=2||support&&support.contradiction<=.2&&
         (support.entailment>=.9&&(!claims||close>=.3)||close>=.5&&support.entailment>=.5||close>=.85&&content(t).length>=4&&support.entailment>=.2)){
        // Supported by wording, or by wording and local inference together.
      }else{
        result.checks.push(support?"Inconclusive semantic support.":"Semantic scoring unavailable or exhausted.");
        if(claims)continue;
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

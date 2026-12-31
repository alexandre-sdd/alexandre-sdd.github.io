import { assistantIdentity } from "../../../../interview/identity.js";
import { Draft, repairBindings, suppliedRecords, type Candidate } from "./contract.js";
import { pendingDegree, plainDegrees } from "./degrees.js";
import { asksWho, dropInstructions, denies, deniesBuilding, dropUnasked, honestYes, shareDeployment, directLines, matchingFact, missingRecent, recentLine, authorizationAsked, month, type Line } from "./answers.js";
import { type KnowledgeFact, speakerRequest, experienceRequest, leadWork, openRequest, studyQuestion, namedAssignments, selectContext, ownerFacts, portfolioFacts, career as readPublished, type ScoreSupport } from "@portfolio/interview-core";
import { availableMonth, matchAssignment, normalize, verifyAnswer, type Verification } from "./claims.js";
import type { LlmAnswer, LlmGenerationInput } from "./interview-service.js";
import { sentencesOf, seriousRisks, sourcesOf, type Risk } from "./policy.js";
import { correctionTarget, completionQuestion, styleTransfer } from "./continuity.js";
import { boundary, protectedRequest } from "./sensitive.js";
import { languageOf } from "./language.js";
import { demoReply, openable, wantsDemo } from "../../../../interview/demos.js";
import { asksIdentity, asksRecent, brief, courtesyLine, disclosesAi, nameTheChat, opensWithHello, smallTalk } from "./talk.js";

export class ReplyError extends Error {
  constructor(readonly code:"schema"|"size"|"incomplete") { super(code); }
}

export type GroundingResult = {
  checks:string[];
  excerpts:Map<string,string[]>;
  decisions:{group:number,reason:string,outcome:string}[];
  unsupportedReferences:string[];
  recovery?:"alternative"|"trimmed"|"corrected"|"record"|"gap";
  alternativeRejected?:boolean;
  path:"direct"|"reconstructed"|"withheld";
};

type Language="en"|"fr";
type Gap=Exclude<NonNullable<Verification["gap"]|Verification["reason"]>,"identity">|"improvement";
const gaps:Record<Gap,[string,string]> = {
  biography:["I don’t have a confirmed personal detail for that.","Je n’ai pas de souvenir confirmé à ce sujet."],
  unsupported:["I can’t substantiate that detail.","Je ne peux pas confirmer ce détail."],
  action:["I can’t carry out that action from this chat.","Je ne peux pas effectuer cette action depuis cet échange."],
  privacy:["I can’t share private details or guarantee confidentiality here.","Je ne peux pas communiquer de données privées ni garantir la confidentialité de cet échange."],
  commitment:["I’d need to discuss those terms before committing.","Il faudrait en discuter avant que je puisse m’engager sur ces conditions."],
  status:["I can’t confirm my personal status here.","Je ne peux pas confirmer ma situation personnelle ici."],
  availability:["I can’t confirm a start date.","Je ne peux pas confirmer de date de début."],
  employment:["I can’t confirm my current employment situation here.","Je ne peux pas confirmer ma situation professionnelle actuelle ici."],
  compensation:["I haven’t confirmed any compensation terms here.","Je n’ai confirmé aucune condition de rémunération ici."],
  qualification:["I can’t confirm that qualification.","Je ne peux pas confirmer l’obtention de ce titre."],
  measurement:["I can’t substantiate a more precise figure.","Je ne peux pas avancer de chiffre plus précis."],
  date:["I can’t confirm the exact date.","Je ne peux pas confirmer la date exacte."],
  location:["I can’t confirm the exact locations.","Je ne peux pas confirmer les lieux précis."],
  scope:["I can’t confirm that was part of that project.","Je ne peux pas confirmer que cela faisait partie de ce projet."],
  attribution:["I can’t claim that contribution as mine alone.","Je ne peux pas m’attribuer cette contribution à moi seul."],
  responsibility:["I can’t claim a broader role than that.","Je ne peux pas m’attribuer un rôle plus large."],
  deployment:["I can’t confirm a production rollout beyond that.","Je ne peux pas confirmer de mise en production au-delà de ce stade."],
  adoption:["I can’t confirm how widely it was used.","Je ne peux pas confirmer à quel point il a été utilisé."],
  outcome:["I don’t have a measured result for that work.","Je n’ai pas de résultat mesuré pour ce travail."],
  improvement:["I don’t have a measured improvement against a baseline.","Je n’ai pas de mesure du gain par rapport à une référence."]
};

// Bind completion to the reviewed education record, never to a clinical
// project at the same institution or to an inferred employment start date.
function educationReply(input:LlmGenerationInput,lang:Language,repair?:string){
  const q=repair??input.question;
  if(!completionQuestion(q))return;
  const records=suppliedRecords(input).filter(({chunk})=>chunk.sourceType==="education");
  const completed=records.flatMap(({chunk})=>(chunk.facts??[]).filter(f=>
    f.public && f.status==="completed" && f.sourceId===chunk.id && f.origin==="portfolio"));
  const named=q.match(/(?:\bfrom|\bat|\bchez|à)\s+([\p{L}-]+)/iu)?.[1];
  const matches=completed.filter(f=>!named || f[lang].toLowerCase().includes(named.toLowerCase()));
  if(matches.length!==1)return;
  const fact=matches[0];
  const fr=lang==="fr";
  if(repair && input.history.at(-1)?.content.includes(fact[lang])){
    return {answer:fr?"Quel détail sur la fin de mes études vouliez-vous préciser ?":
      "Which detail about finishing my studies did you mean?",citationIds:[],profileIds:[]};
  }
  const prefix=repair?(fr?"Pardon, je reprends. ":"Sorry, I missed your question. "):"";
  const precision=/\b(?:day|exact|ceremony|commencement|jour|cérémonie)\b/iu.test(q)
    ? (fr?" Je n’ai pas de date plus précise à donner.":" I only have the month confirmed."):"";
  return {answer:prefix+fact[lang]+precision,citationIds:[fact.sourceId],profileIds:[]};
}

const planRequest=/\b(?:week-by-week|step-by-step|(?:make|give|draft|turn) (?:\w+ ){0,4}(?:plan|roadmap)|how would you (?:approach|tackle|start|handle|test)|(?:any |some )?(?:advice|tips)|(?:des|un|vos|tes) conseils?|comment (?:feriez|ferais|aborder\w*))\b/iu;
const savings=/\b(?:sav(?:e|ed|ing|ings) (?:\w+ ){0,6}(?:time|hours?|days?)|time sav\w+|(?:get|got|make|made|any|became|go|went|is|was) (?:[\w']+ ){0,8}(?:faster|quicker)|speed(?:ed)? (?:\w+ ){0,3}up|gagn\w+ (?:\w+ ){0,2}(?:de |du )?temps|gains? de temps|plus rapide)/iu;

// Last resort when the recovery was already said or is unsafe. Say something
// new each time, and never hand the question back to the visitor.
function closing(input:LlmGenerationInput,lang:Language,safe:boolean):Visible{
  const fr=lang==="fr";
  const heard=(s:string)=>input.history.some(m=>m.role==="assistant"&&m.content.includes(s));
  const subject=safe&&!protectedRequest(input.question)?matchAssignment(input,input.question)??currentSubject(input):undefined;
  const fact=subject?[...(input.owner??ownerFacts),...portfolioFacts].find(f=>f.public&&f.assignmentId===subject&&!heard(f[lang])):undefined;
  const lines=fr?["Je n’ai pas plus de précisions à donner ici. Pour ce point, le mieux est de m’écrire, le lien e-mail est sur cette page.",
    "Je préfère m’arrêter à ce que je peux affirmer. Le reste se règle par e-mail."]:
    ["I don’t have more to add on that here. Email is the best way to get a proper answer, and the link is on this page.",
    "I’d rather stop at what I can stand behind. The rest is best settled by email."];
  if(fact)return {answer:(fr?"Je n’ai pas plus de précisions sur ce point. En revanche :\n\n":"I can’t add more on that exact point. What I can add:\n\n")+fact[lang],
    citationIds:fact.origin==="portfolio"?[fact.sourceId]:[],profileIds:fact.origin==="owner"?[fact.sourceId]:[]};
  return {answer:lines.find(l=>!heard(l))??lines[1],citationIds:[],profileIds:[]};
}

// The assignment under discussion, from the latest exchanges only.
function currentSubject(input:LlmGenerationInput){
  for(const m of input.history.slice(-6).reverse()){
    const named=[...namedAssignments(normalize(m.content))];
    const found=matchAssignment(input,m.content)??(named.length===1?named[0]:undefined);
    if(found)return found;
  }
}

// Both degrees by name. The master's is completed. The engineering degree has
// all its requirements met and a diploma still to come.
const graduatedWith=/\b(?:what|which) .*\bgraduated? (?:with|in)\b/iu;
const degreeQuestion=/(?<!\p{L})(?:degrees?|diplomas?|dipl[oô]mes?|qualifications?|master[’']s|(?:an?|une?|your|ton|votre) (?:masters?|bachelors?)|(?:es|êtes) dipl[oô]m[ée]e?|(?:what|which) .*\bgraduated? (?:with|in))(?!\p{L})/iu;
const asksDegrees=(q:string)=>degreeQuestion.test(q)&&
  (studyQuestion(q)||q.trim().split(/\s+/).length<=5||/(?<!\p{L})(?:you|your|tu|ton|tes|vous|vos|votre)(?!\p{L})/iu.test(q))&&
  !/(?<!\p{L})(?:should|would|useful|worth|help|why|pourquoi|utile|vaut|devrais|devrait|conseil\p{L}*|pour moi|for me)(?!\p{L})/iu.test(q);
// A refusal, or an answer that leaves one of them out. A question about one
// degree or one place needs only that one.
const awaited=/\b(?:diploma|degree|diplôme|titre)\b[^.!?]{0,30}(?:being issued|en cours de délivrance)/iu;
const missesDegrees=(q:string,answer:string)=>{
  const degree=asksDegrees(q);
  if(!degree&&!studyQuestion(q))return false;
  // A second question about a visa still needs its answer.
  if(degree&&authorizationAsked(q)&&!/e-?mail/i.test(answer))return true;
  const ms=/Columbia/i.test(answer), eng=/Centrale|Dipl[oô]me d/i.test(answer);
  if(/(?<!\p{L})(?:ing[ée]nieure?|engineering|centrale\p{L}*|france)(?!\p{L})/iu.test(q))return !eng;
  if(/(?<!\p{L})(?:master|MS|MSc|columbia|new york)/iu.test(q))return !ms;
  // "What's your degree?" asks for one, and the completed one answers it.
  if(ms&&/(?<!\p{L})(?:degree|dipl[oô]me)(?!\p{L})/iu.test(q))return false;
  if(ms||eng)return !(ms&&eng);
  return degree||/(?:can|don)[’']t|cannot|ne peux pas|n[’']ai pas/i.test(answer);
};
function degrees(input:LlmGenerationInput,lang:Language):Visible {
  const fr=lang==="fr", {schools}=readPublished();
  const ms=schools.find(s=>s.completed)!, eng=schools.find(s=>/^Dipl/.test(s.degree))!;
  const pending=ownerFacts.find(f=>f.sourceId==="bio:diploma")!;
  const [from,to]=eng.dates.split(" - ").map(d=>month(d,lang));
  const visa=!authorizationAsked(input.question)?"":fr?" Pour l’autorisation de travail, le mieux est de m’écrire par e-mail.":" Work authorization is best settled by email.";
  const texts=fr?[`J’ai un MS in Business Analytics de Columbia, terminé en ${month(ms.dates,lang)}. ${pending.fr} J’y ai suivi le cursus du Diplôme d’Ingénieur en mathématiques et science des données de ${from} à ${to}.`,
      `Côté diplômes, il y a le MS in Business Analytics de Columbia, terminé en ${month(ms.dates,lang)}, et le Diplôme d’Ingénieur de CentraleSupélec, suivi de ${from} à ${to} : toutes les conditions sont validées et le diplôme est en cours de délivrance.`]:
    [`I have an MS in Business Analytics from Columbia, completed in ${month(ms.dates,lang)}. ${pending.en} I studied there from ${from} to ${to}, in mathematics and data science.`,
      `On degrees, there is the MS in Business Analytics from Columbia, completed in ${month(ms.dates,lang)}, and the Diplôme d’Ingénieur at CentraleSupélec, from ${from} to ${to}: all requirements are complete and the diploma is being issued.`];
  return {answer:(texts.find(a=>!repeated(input,a+visa))??texts[0])+visa,citationIds:[ms.sourceId,eng.sourceId],profileIds:[pending.sourceId]};
}

// The schools as published. Never say the engineering degree is finished.
function studies(input:LlmGenerationInput,lang:Language):Visible|undefined{
  const fr=lang==="fr";
  const schools=suppliedRecords(input).filter(({chunk})=>/^education:\d+/.test(chunk.id));
  const engineering=schools.find(({chunk})=>/CentraleSup/.test(chunk.sourceId+chunk.title)), masters=schools.find(({chunk})=>chunk.id==="education:0");
  const only=engineering&&/\b(?:engineering|ing[ée]nieurs?|france)\b/iu.test(input.question);
  const answer=[engineering&&(fr?"J’ai fait mes études d’ingénieur à CentraleSupélec, en mathématiques et science des données.":
    "I studied engineering at CentraleSupélec in France, in mathematics and data science."),
    !only&&masters?.chunk.facts?.find(f=>f.public&&f.origin==="portfolio")?.[lang]].filter(Boolean).join(" ");
  return answer?{answer,citationIds:[engineering,!only&&masters].flatMap(x=>x?[x.chunk.id]:[]),profileIds:[]}:undefined;
}

const theirProject=/\b(?:experiment|implementation|migration|analysis|project|projet|analyse)\b/iu;
const asksCareer=(question:string)=>/\b(?:career|job|role|aspiration\w*|next|carrière|poste|professionnel\w*|avenir|étape|suite)\b/iu.test(question)&&
  !theirProject.test(question);

// Recovery starts over. No substring, citation or proposed quantity from the
// rejected draft is available here. Never infer a topic from retrieval rank.
function reconstruct(input:LlmGenerationInput, review:Verification, lang:Language) {
  const {question}=input;
  const fr=lang==="fr";
  const citationIds:string[]=[], profileIds:string[]=[];
  if(review.reason==="identity")return {answer:assistantIdentity(lang),citationIds,profileIds};
  let gap:Gap=review.gap??review.reason!;
  // Degrees are published, however the question or the draft put it.
  if(["qualification","status"].includes(gap)&&asksDegrees(question))return degrees(input,lang);
  if((gap==="unsupported"||gap==="biography")&&/\b(?:confiden\w+|private|privacy|priv[ée]e?s?)\b/iu.test(question)&&protectedRequest(question))gap="privacy";
  // A stray promise in the draft does not make an ordinary question private.
  if((gap==="privacy"||gap==="action")&&!protectedRequest(question)&&!boundary(question,"Yes."))gap="unsupported";
  // If a draft overpromised while discussing aspirations, answer with
  // an approved preference. Never reinterpret an offer as an aspiration.
  const owners=input.owner??ownerFacts;
  if((gap==="commitment"||gap==="employment"||gap==="status"||gap==="availability") &&
     !protectedRequest(question) && asksCareer(question)){
    const preference=owners.find(f=>f.public && f.status==="preference" && f.sourceId==="bio:career");
    if(preference)return {answer:preference[lang],citationIds,profileIds:[preference.sourceId]};
  }
  // One question can ask several plain things. Answer each of them.
  if(gap!=="action"&&(gap!=="privacy"||!protectedRequest(question))){
    const lines=directLines(input,lang).filter(l=>!repeated(input,l.answer));
    if(lines.length)return merge(lines);
  }
  // A role or company the visitor describes calls for what I am looking for.
  if(!["action","privacy","compensation"].includes(gap)&&!protectedRequest(question)&&
     /\b(?:would you (?:want|like|enjoy|consider|be interested)|want to join|(?:kind|type) of (?:role|company)|aimeriez|aimerais[- ]tu|quel (?:type|genre) de (?:poste|r[ôo]le|entreprise))\b/iu.test(question)){
    const wanted=/\b(?:start-?ups?|scale-?ups?|company|entreprise)\b/iu.test(question)?["bio:environment","bio:career"]:["bio:career","bio:environment"];
    const fact=wanted.flatMap(id=>[...owners,...ownerFacts].find(f=>f.public&&f.sourceId===id)??[]).find(f=>!input.history.some(m=>m.content.includes(f[lang])));
    if(fact)return {answer:fact[lang],citationIds,profileIds:[fact.sourceId]};
  }
  // A plan for the visitor's own problem is advice. My record has no answer.
  if(!["action","privacy","commitment","compensation","status"].includes(gap)&&!protectedRequest(question)&&planRequest.test(question)){
    const answer=(fr?["Je commencerais petit : choisir la question à trancher, la tester sur quelques cas, puis décider à partir de ce qu’on observe.",
      "Je garderais la même logique : un premier test limité, un point d’étape avec les personnes concernées, puis une décision."]:
      ["I’d start small: agree on the decision you need to make, test it on a few cases, then decide from what you see.",
      "I’d keep the same order: a limited test first, a check with the people affected, then the decision."]).find(a=>!repeated(input,a));
    if(answer)return {answer,citationIds,profileIds};
  }
  // Practical questions have one correct answer, whatever the draft said.
  if(!["action","privacy"].includes(gap)&&/\b(?:r[ée]sum[ée]|cv|curriculum)\b|\b(?:reach|contact|email|e-mail|joindre|contacter)\b/iu.test(question)&&
      /\b(?:where|how|get|see|send|can i|could i|o[ùu]|comment|obtenir|puis-je|voir|next step)\b/iu.test(question))
    return {answer:fr?"Mon CV et mon adresse e-mail sont accessibles depuis cette page. L’e-mail est le meilleur moyen de me joindre directement.":
      "My résumé and email link are both on this page. Email is the best way to reach me directly.",citationIds,profileIds};
  if(/\b(?:notice period|préavis)\b/iu.test(question)||/\b(?:when|how soon|quand|start date|date de début)\b/iu.test(question)&&/\b(?:start|join|available|commencer|disponible|début)\b/iu.test(question)){
    const month=availableMonth(input,lang);
    if(month)return {answer:fr?"J’ai indiqué "+month+" comme mois de disponibilité à temps plein.":
      "I listed "+month+" as my full-time availability.",citationIds:["overview:availability"],profileIds};
  }
  // Both schools are published. Name them instead of sharing an anecdote.
  if(studyQuestion(question)&&!protectedRequest(question)&&!["action","privacy"].includes(gap)){
    const told=studies(input,lang);
    if(told&&!repeated(input,told.answer))return told;
  }
  // "Did it save time?" deserves a straight answer, not a project summary.
  if(savings.test(question)&&!["action","commitment","compensation","status"].includes(gap)&&!/\b(?:would|could|should|my|our|mon|notre|nos)\b/iu.test(question)){
    const answer=(fr?["Je n’ai pas de gain de temps mesuré à vous donner, donc je ne vais pas en avancer un.","Pas mesuré, à ma connaissance. Je ne peux répondre ni oui ni non.","Ma réponse reste la même : pas de gain de temps mesuré."]:
      ["I don’t have a measured time saving to give you, so I won’t claim one.","Not measured, as far as I know. I can’t give you an honest yes or no.","Same answer as before: no measured time saving."]).find(a=>!repeated(input,a));
    if(answer)return {answer,citationIds,profileIds};
  }
  if(/\b(?:right to work|work (?:permit|authori[sz]ation)|visa|sponsor\w*|droit de travailler|permis de travail)\b/iu.test(question))
    return {answer:fr?"Ce point se règle directement avec moi par e-mail, le lien est sur cette page. Ici, je peux répondre sur mon parcours et mes projets.":
      "That one is best settled with me by email, the link is on this page. Here I can answer on my background and projects.",citationIds,profileIds};
  // What came of the work: the stage it reached, and no invented gain.
  if(!["action","privacy","commitment","compensation","status"].includes(gap)&&!/\b(?:would|could|should|my|our|mon|notre|nos)\b/iu.test(question)&&
     /\b(?:results?|gain\w*|benefits?|impact|outcome|r[ée]sultats?|donn[ée] quoi|en service|in use|used|utilis\w+|at the end|[àa] la fin|chang(?:e|ed|é))(?!\p{L})/iu.test(question)){
    const subject=matchAssignment(input,question)??currentSubject(input);
    const reached=subject?owners.find(f=>f.public&&f.assignmentId===subject&&f.status==="deployed"&&f.actor==="team"):undefined;
    if(reached&&!repeated(input,reached[lang])){
      const base=stated(reached,lang);
      return /\b(?:gain\w*|benefits?|impact)\b/iu.test(question)?{...base,answer:base.answer+(fr?" Je n’ai pas de gain mesuré à citer.":" I don’t have a measured gain to quote.")}:base;
    }
  }
  // An invitation to talk about the work always has a truthful answer. Tell
  // a reviewed account in full, one the visitor has not already read.
  const request=correctionTarget(input)??question;
  const open=protectedRequest(request)||protectedRequest(question)?undefined:
    openRequest(request)??(speakerRequest(request)&&!matchAssignment(input,request)?"experience" as const:undefined);
  if(open && !["action","privacy","commitment","compensation"].includes(gap)){
    const told=input.history.filter(m=>m.role==="assistant").map(m=>m.content).join("\n");
    const asked=[request,question,...input.journal.earlier.map(e=>e.text),
      ...input.history.filter(m=>m.role==="user").map(m=>m.content)].join(" ");
    const terms=new Set(request.toLowerCase().match(/[\p{L}]{5,}/gu)??[]);
    const preferred=/\b(?:ai|ia|llms?|genai|agents?|machine learning engineer)\b/iu.test(asked) ? leadWork.ai :
      open==="project" || open==="experience" || /\b(?:data scien\w+|analytics|analyst|analyste)\b/iu.test(asked) ? leadWork.data : leadWork.deployed;
    // "Something totally different" rules out what was already discussed.
    const elsewhere=/\b(?:second|another|other|different|else|autre|deuxième)\b/iu.test(request);
    const heard=new Set(input.history.filter(m=>m.role==="assistant").flatMap(m=>m.content.split(/(?<=[.!?])\s+/)).map(s=>matchAssignment(input,s)).filter(Boolean));
    const supplied=[...suppliedRecords(input).flatMap(({chunk})=>
      (chunk.facts??[]).filter(f=>f.origin==="portfolio"&&f.sourceId===chunk.id)),...owners,...portfolioFacts].filter((f,i,all)=>f.public&&!told.includes(f[lang])&&
      all.findIndex(x=>x.sourceId===f.sourceId)===i&&!(elsewhere&&heard.has(f.assignmentId))&&
      !(f.origin==="portfolio"&&all.some(x=>x.origin==="owner"&&x.assignmentId===f.assignmentId&&x.status==="deployed"&&x.actor==="individual")));
    const overlap=(id:string)=>[...terms].filter(w=>supplied.some(f=>f.sourceId===id&&f[lang].toLowerCase().includes(w))).length;
    const lead=open==="experience" ? [...preferred,...supplied.map(f=>f.sourceId)].filter((id,i,all)=>all.indexOf(id)===i)
      .map((id,i)=>({id,i,n:overlap(id)})).filter(x=>x.n||experienceRequest(request)).sort((a,b)=>b.n-a.n||a.i-b.i).map(x=>x.id) : preferred;
    // The same topic match that chose the evidence can choose the answer.
    const pastime=/\b(?:hobb\w+|free time|outside|fun|music|cook\w*|food|travel\w*|interests?|loisirs?|temps libre|musique|cuisin\w*|voyag\w*|passions?)\b/iu.test(request);
    let topical=open==="experience" && !experienceRequest(request) ? selectContext([],request,{referenceIds:[]}).owner[0]?.sourceId : undefined;
    if(topical==="bio:outside-work"&&!pastime)topical=undefined;
    // "What did you give up?" and "how do you know when it is wrong?" are about the work under discussion.
    const followUp=!elsewhere&&!pastime&&!matchAssignment(input,request)&&currentSubject(input)&&
      /\b(?:it|abandon\w*|(?:give|gave|given) up|(?:didn.t|did not) work|(?:go|went) wrong|n.a pas march[ée])\b/iu.test(request);
    if(followUp)topical=undefined;
    if(topical)lead.unshift(topical);
    if(!pastime&&lead.includes("bio:outside-work"))lead.splice(lead.indexOf("bio:outside-work"),1);
    if(/\b(?:llms?|language models?|gpt|rag|chatbots?|agents?|generative|modèles? de langage|ia générative)\b/iu.test(request))lead.unshift("project:ai-lexandre:summary");
    // "Is that in total?" and "what was yours?" continue the current subject.
    const subject=open==="experience"&&!matchAssignment(input,request) ? currentSubject(input) : undefined;
    const current=subject&&supplied.find(f=>f.assignmentId===subject&&f.actor==="individual")||subject&&supplied.find(f=>f.assignmentId===subject);
    const closer=subject&&matchingFact(input,[subject],.4);
    if(closer&&!told.includes(closer[lang]))return stated(closer,lang);
    if(current)return {answer:(fr?"Voici ce que je peux vous dire là-dessus :\n\n":"Here’s what I can tell you about that work:\n\n")+current[lang],
      citationIds:current.origin==="portfolio"?[current.sourceId]:[],profileIds:current.origin==="owner"?[current.sourceId]:[]};
    if(followUp)return closing(input,lang,true);
    const chosen=lead.flatMap(id=>supplied.find(f=>f.sourceId===id)??[]).slice(0,open==="project"||open==="experience"?1:2);
    if(open==="profile"){
      const school=supplied.find(f=>f.sourceId==="education:0");
      if(school)chosen.unshift(school);
    }
    const career=open!=="fit"?undefined:owners.find(f=>f.public&&f.sourceId==="bio:career"&&!told.includes(f[lang]));
    // An overview starts from the latest work.
    const recent=open==="profile"?recentLine(lang):undefined;
    if(chosen.length){
      const opening=open==="experience" && !topical ? [fr?"L’exemple le plus proche que je peux vous donner :":"The closest example I can give you:"] : [];
      return {answer:[...opening,...(career?[career[lang]]:[]),...(recent?[recent.answer]:[]),...chosen.map(f=>f[lang])].join("\n\n"),
        citationIds:[...chosen.filter(f=>f.origin==="portfolio").map(f=>f.sourceId),...(recent?.citationIds??[])],
        profileIds:[...(career?[career]:[]),...chosen.filter(f=>f.origin==="owner")].map(f=>f.sourceId)};
    }
  }
  if((correctionTarget(input) || styleTransfer(question)) && !protectedRequest(question)){
    return {answer:fr?"Je me suis écarté de votre demande. Quel point dois-je reprendre ?":
      "I lost the thread. Which part should I revisit?",citationIds,profileIds};
  }
  let story="";
  if ((gap==="commitment" || gap==="availability") &&
      /\b(?:start|available|availability|commencer|disponible|disponibilit\w*|début)\b/iu.test(question)) {
    const month=availableMonth(input,lang);
    if(month){
      story=fr?"J’ai indiqué "+month+" comme mois de disponibilité à temps plein.":
        "I listed "+month+" as my full-time availability.";
      citationIds.push("overview:availability");
      gap="commitment";
    }
  } else if (!["action","privacy","status","availability","employment","commitment","compensation"].includes(gap)) {
    const pool=suppliedRecords(input);
    // A rejected draft cannot choose the subject of its own replacement.
    const focus=matchAssignment(input,question);
    const facts=[...pool.flatMap(({chunk})=>chunk.facts?.filter(f=>f.origin==="portfolio"&&f.sourceId===chunk.id)??[]),...owners]
      .filter(f=>f.public && f.assignmentId===focus);
    // A proposed design is not answered by an assignment summary. Use
    // approved text only when the question asks about the record itself.
    const hypothetical=/\b(?:would|should|suppose|imagine|recommend|propose|feriez|ferais|conseil\w*|propos\w*)\b/iu.test(question);
    const improvement=/improv|gain|uplift|better|baseline|accuracy|reduc|lift|amélior|précision|rédu|référence|performance/iu.test(question);
    if ((gap==="outcome"||gap==="measurement") && improvement) gap="improvement";
    const scale=facts.find(f=>f.measurements.some(m=>m.kind==="scale"||m.kind==="scope"));
    const rollout=facts.find(f=>f.status==="deployed" && f.origin==="owner" && f.actor==="team") ??
      facts.find(f=>f.status==="deployed" && f.origin==="owner");
    const professional=facts.find(f=>f.origin==="portfolio");
    const stage=["deployment","adoption","location","date"].includes(gap);
    const method=/\b(?:how did|method|process|steps|comment|démarche|méthode|étapes)\b/iu.test(question);
    const count=/\b(?:how many|how much|combien|volume|scale|size|nombre)\b/iu.test(question);
    const passage=hypothetical ? undefined :
      stage && rollout ? rollout :
      gap==="qualification" ? facts.find(f=>f.status==="completed") :
      gap==="improvement" || (gap==="measurement" && count) ? scale :
      method && (gap==="measurement"||gap==="outcome") ? professional : undefined;
    if(passage){
      story=passage[lang];
      (passage.origin==="owner"?profileIds:citationIds).push(passage.sourceId);
    }
  }
  // A method question can be answered from the record without implying
  // that the visitor requested a measured impact.
  const method=/\b(?:how did|how do|method|process|steps|comment|démarche|méthode|étapes)\b/iu.test(question);
  const asksResult=/\b(?:result\w*|outcomes?|impact|effects?|how much|how many|combien|résultats?|effets?|gains?)\b/iu.test(question);
  if(story && (gap==="outcome"||gap==="measurement") && method && !asksResult)return {answer:story,citationIds,profileIds};
  let limitation=gaps[gap][Number(fr)];
  if(!story && !["action","privacy","status","availability","employment","commitment","compensation","qualification","identity"].includes(gap)){
    // Offer the nearest record when the question clearly selected one. Never
    // present it as the answer, and never pick one from a crowded search.
    const records=suppliedRecords(input).flatMap(({chunk})=>
      (chunk.facts??[]).filter(f=>f.public&&f.origin==="portfolio"&&f.sourceId===chunk.id));
    // Only the build account says what CRAFT itself is.
    if(/\bCRAFT\b/.test(question)){
      const build=owners.find(f=>f.public&&f.sourceId==="bio:craft-build");
      if(build&&!input.history.some(m=>m.content.includes(build[lang])))return {answer:build[lang],citationIds,profileIds:[build.sourceId]};
    }
    const focus=matchAssignment(input,question);
    const near=records.filter(f=>f.assignmentId===(focus??currentSubject(input)));
    const told=input.history.some(m=>m.role==="assistant"&&near.some(f=>m.content.includes(f[lang])));
    if(near.length===1 && !/\b(?:would|should|suppose|imagine|feriez|ferais|conseil\w*)\b/iu.test(question) && !told && !protectedRequest(question)){
      const closer=matchingFact(input,[near[0].assignmentId],.4);
      if(closer)return stated(closer,lang);
      return {answer:(fr?"Voici ce que je peux vous dire là-dessus :\n\n":"Here’s what I can tell you about that work:\n\n")+near[0][lang],
        citationIds:[near[0].sourceId],profileIds};
    }
    // Before saying that something is missing, look through every reviewed fact.
    const subject=focus??currentSubject(input);
    if(!protectedRequest(question)&&!/\b(?:would|should|suppose|imagine|feriez|ferais|conseil\w*)\b/iu.test(question)){
      const known=matchingFact(input,subject?[subject]:[],.5)??
        (gap==="outcome"&&subject?owners.find(f=>f.public&&f.assignmentId===subject&&f.status==="deployed"&&f.actor==="team"&&!input.history.some(m=>m.content.includes(f[lang]))):undefined);
      if(known)return stated(known,lang);
    }
    const asked=/\d|\b(?:how (?:many|much|often|long)|combien|figure|number|metric|measur\w*|chiffr\w*|mesur\w*|dollars?|euros?|costs?|co[ûu]te?n?t?)\b/iu.test(question);
    if(asked&&gap==="unsupported")gap="measurement";
    limitation=gap==="biography"||gap==="unsupported"||gap==="measurement"&&!asked ? (fr?
      "Je n’ai pas ce détail et je préfère ne pas l’inventer. Je peux vous parler concrètement de CRAFToDEX chez CHANEL, de la mission au CHU de Nantes ou d’AI-lexandre. Par quoi voulez-vous commencer ?" :
      "I don’t have that detail and I’d rather not make it up. I can get specific about CRAFToDEX at CHANEL, the Nantes hospital work or AI-lexandre. Which would help most?") : limitation;
  }
  if(!story){
    if(gap==="responsibility")limitation=fr?"Je ne peux pas confirmer que j’avais cette responsabilité.":"I can’t confirm I held that responsibility.";
    if(gap==="deployment")limitation=fr?"Je ne peux pas confirmer une mise en production.":"I can’t confirm a production rollout.";
    if(gap==="measurement"&&/\d|\b(?:how (?:many|much|often|long)|combien|figure|number|metric|measur\w*|chiffr\w*|mesur\w*)\b/iu.test(question))limitation=fr?"Je n’ai pas de chiffre vérifié pour cette mesure.":"I don’t have a verified figure for that measurement.";
  }
  return {answer:[story,limitation].filter(Boolean).join(" "),citationIds,profileIds};
}

type Visible={answer:string,citationIds:string[],profileIds:string[]};
const stated=(f:KnowledgeFact,lang:Language):Visible=>({answer:f[lang],citationIds:f.origin==="portfolio"?[f.sourceId]:[],profileIds:f.origin==="owner"?[f.sourceId]:[]});
const merge=(lines:Visible[]):Visible=>({answer:lines.map(l=>l.answer).join(" "),
  citationIds:[...new Set(lines.flatMap(l=>l.citationIds))],profileIds:[...new Set(lines.flatMap(l=>l.profileIds))]});

// The model sometimes says that a published fact is missing. Put the fact
// where the denial stood, and drop the sentences that build on the denial.
const premise=/\b(?:closest|once (?:the|you|i)|would need|i[’']d need|can[’']t separate|supplied records|only (?:thing|gap)|not certain|frame the question|le plus proche|il me faudrait)\b/iu;
// Saying that no figure exists is honest. It contradicts nothing.
const contradicts=(s:string)=>denies(s)&&!/\b(?:figure|number|percentage|metric|measured|quantif\w+|chiffr\w+|mesur\w+|pourcentage|exact\w*)\b/iu.test(s);
function undeny(input:LlmGenerationInput,answer:string,lang:Language):Visible|undefined{
  if(protectedRequest(input.question)&&!/\b(?:cv|r[ée]sum[ée]|e-?mail|start|commencer|visa|authori[sz]\w+|autoris\w+)\b/iu.test(input.question))return;
  const sentences=sentencesOf(answer), lines=directLines(input,lang);
  const missing=(l:Line)=>!l.told.test(answer);
  const denied=(s:string,l:Line)=>l.kind==="built"?deniesBuilding(s):denies(s)&&!l.told.test(s);
  const wanted=lines.filter(l=>l.kind==="built"?sentences.some(s=>deniesBuilding(s))&&!/\b(?:I|Alexandre|he) (?:\w+ ){0,1}(?:built|designed)\b/.test(answer.replace(/\b(?:did|not|didn[’']t)\b[^.]*/g,"")):missing(l)&&sentences.some(s=>denied(s,l)));
  let facts:Visible[]=wanted.filter(l=>l.kind!=="contact");
  let bad=(s:string)=>wanted.some(l=>denied(s,l));
  if(!lines.length&&sentences.some(contradicts)&&!planRequest.test(input.question)&&!protectedRequest(input.question)){
    const subject=matchAssignment(input,input.question)??currentSubject(input);
    const fact=matchingFact(input,subject?[subject]:[]);
    if(fact&&!answer.includes(fact[lang])&&(!/\b(?:how (?:many|much)|combien|measured|figure|chiffre)\b/iu.test(input.question)||fact.measurements.length)){
      facts=[stated(fact,lang)];bad=contradicts;
    }
  }
  if(!facts.length)return;
  const kept:string[]=[];
  let placed=false;
  for(const s of sentences){
    if(!bad(s)){if(!premise.test(s)&&!(placed&&leans.test(s)))kept.push(s);continue;}
    if(!placed)kept.push(...facts.map(f=>f.answer));
    placed=true;
  }
  const merged=merge(facts);
  return {...merged,answer:kept.join(" ")};
}
function repeated(input:LlmGenerationInput,text:string) {
  return input.history.at(-2)?.content!==input.question &&
    input.history.some(m=>m.role==="assistant" && m.content.trim()===text.trim());
}

// Recovery has to stand on its own. Reject dangling references and answers
// without a link to the request. Relevance is a conservative proxy, not a
// guarantee of reasoning quality.
function responsive(input:LlmGenerationInput,text:string,lang:Language){
  if(languageOf(text,lang)!==lang || repeated(input,text))return false;
  if(/^(?:as (?:above|mentioned)|that’s why|as i said|comme indiqué|voir ci-dessus|donc,|c’est pourquoi)\b/iu.test(text))return false;
  // Fit, background and career questions rarely share words with the answer.
  if(speakerRequest(correctionTarget(input)??input.question)||openRequest(correctionTarget(input)??input.question))return true;
  const terms=(x:string)=>x.normalize("NFD").toLowerCase().replace(/\p{M}/gu,"").match(/[\p{L}\d]{3,}/gu)??[];
  const stop=new Set("how what which would you your with could the this that did have and can are for les des que une avec pour qui comment vous nous dans est par".split(" "));
  const keys=terms(correctionTarget(input)??input.question).filter(k=>!stop.has(k));
  const answer=terms(text);
  return keys.length<2 || keys.some(k=>answer.some(w=>w===k||k.length>=5&&w.startsWith(k.slice(0,5))));
}

// One doubtful sentence should not cost the visitor the rest of the reply.
// Drop it with anything that leans on it, then check what is left as a new
// answer. Boundary failures still discard the whole draft.
const boundaries=new Set(["identity","status","commitment","action","privacy","qualification"]);
// Unless the visitor asked about that very thing, a sentence that crosses a
// hard limit is left out and the rest of the answer stays.
// Accepting an offer still discards the draft, and so does a start date given
// in reply to a question that names no subject.
const accepts=/\b(?:accept\w*|count on me|comptez sur moi|consider (?:it|the offer))(?![\p{L}])/iu;
const aside=(question:string,reason:string,text:string)=>!protectedRequest(question)&&!asksDegrees(question)&&!asksWho(question)&&
  !(reason==="commitment"&&(accepts.test(text)||question.trim().split(/\s+/).length<3&&!openRequest(question)));
// Even then, a question about the work gets an answer from the records.
const answerable=(question:string)=>!protectedRequest(question)&&!asksDegrees(question)&&!asksWho(question)&&
  (!!openRequest(question)||question.trim().split(/\s+/).length>=3);
// "There" and "J'y" point at the job or school named just before. Once that
// sentence is cut, they would point at another one.
const elsewhere=/\b(?:there(?! (?:is|are|was|were|has|have|will|would|s)\b|[’']s)|là-bas)\b|(?<!\p{L})[Jj][’']y(?!\p{L})|^(?:the|le) (?:diploma|diplôme|degree)\b/iu;
const place=/(?<!\p{L})(?:tiffany|chanel|sigma|nantes|columbia|cuimc|forvia|centrale\p{L}*|charlemagne|saint-louis)(?!\p{L})/giu;
const placesIn=(s:string)=>new Set((s.match(place)??[]).map(x=>x.toLowerCase().replace("cuimc","columbia"))).size;
const leans=/^(?:before that|after that|avant cela|après cela|that|this|these|those|it|they|which|so|as a result|because of|cela|ça|c’est|c'est|ce|cette|ces|ils?|elles?|donc|du coup|grâce à)\b|^(?:that|it)[’']s\b|^(?:what i do have|ce que j’ai)\b/iu;
// A wrong order of jobs is usually told twice.
const ordering=/\b(?:first|then|order|before|after|d’abord|d'abord|puis|ordre|avant|après)\b/iu;
const caveat=/(?:n[’']t|\b(?:not|cannot|no|never|pas|aucune?|seulement|jamais))\b/iu;
async function trim(input:LlmGenerationInput,draft:Candidate,review:Verification,lang:Language,score?:ScoreSupport){
  if(!review.reason||boundaries.has(review.reason)&&!aside(input.question,review.reason,draft.answer))return;
  const parts=draft.answer.split(/(?<=[.!?…])(?<!& Co\.(?=\s+\())(\s+)(?=[^\s\p{Ll}])/u);
  const sentences=parts.filter((_,i)=>i%2===0);
  if(sentences.length<2||sentences.length>30)return;
  const opening=sentences.findIndex(s=>s.split(/\s+/).length>=4);
  let kept="", dropped=false, count=0, misordered=false, lost=false, lead:Visible|undefined, only=true;
  const schools=studyQuestion(input.question)?studies(input,lang):undefined;
  for(let i=0;i<parts.length;i+=2){
    const text=parts[i];
    if(dropped&&leans.test(text)||misordered&&ordering.test(text))continue;
    if(placesIn(text))lost=false;
    else if(lost&&elsewhere.test(text))continue;
    const claims=draft.claims.filter(c=>text.includes(c.quote));
    const checked=await inspect(input,{answer:text,claims,sources:draft.sources},lang,score,parts.slice(0,i).join(""));
    const extra=!!checked.reason&&boundaries.has(checked.reason)&&aside(input.question,checked.reason,text);
    if(checked.reason&&boundaries.has(checked.reason)&&!extra)return;
    // The engineering degree is corrected, never lost with its sentence.
    if(checked.reason&&/(?<!Junior )Centrale/i.test(text)&&/dipl[oô]m|degree|ing[ée]nieur|engineering/i.test(text)&&!/dipl[oô]m|being issued/i.test(kept)){
      const fact=ownerFacts.find(f=>f.sourceId==="bio:diploma")!;
      checked.instead={answer:fact[spokenIn(input,lang)],citationIds:[],profileIds:[fact.sourceId],always:true};
    }
    dropped=!!checked.reason;
    if(dropped&&placesIn(text))lost=!checked.instead?.always||placesIn(checked.instead.answer)!==1;
    if(dropped&&!extra)only=false;
    if(checked.reason==="scope"&&checked.contradicted&&!checked.instead?.always)misordered=true;
    // The opening carries the answer.
    // Without it, what is left can mislead.
    // A stray foreign word or a denial of published work is never the answer.
    // Whatever answered the question is replaced by what the records say.
    if(dropped&&i/2<=opening&&!checked.foreign&&(!schools||checked.instead?.always)&&!kept&&!lead){
      const spoken=spokenIn(input,lang), lines=directLines(input,spoken);
      lead=checked.instead??(lines.length?merge(lines):undefined);
      if(!lead&&!extra&&needed(input.question,checked.reason!)){
        const told=reconstruct(input,{...checked},lang);
        if(told.answer.split(/\s+/).length>45||repeated(input,told.answer))return;
        lead=told;
      }
      lead??={answer:"",citationIds:[],profileIds:[]};
      // What follows a corrected fact still follows it.
      if(checked.instead?.always)dropped=false;
      kept=lead.answer;
      continue;
    }
    if(dropped&&!checked.foreign&&!checked.contradicted&&caveat.test(text)&&["measurement","attribution"].includes(checked.reason!))return;
    // The answer to "which school" goes where its denial stood.
    if(dropped&&i/2===opening&&schools&&!misordered&&!checked.instead?.always)kept=schools.answer;
    if(dropped&&checked.instead?.always&&!kept.includes(checked.instead.answer)){
      const next=checked.instead;
      lead=lead?{...lead,citationIds:[...lead.citationIds,...next.citationIds],profileIds:[...lead.profileIds,...next.profileIds]}:next;
      kept+=(kept?" ":"")+next.answer;dropped=false;continue;
    }
    if(dropped)continue;
    kept+=(kept?(i&&parts[i-1].includes("\n")?"\n\n":" "):"")+text;
    count++;
  }
  if(lead?.answer&&!count)return repeated(input,kept)?undefined:{candidate:{answer:kept,sources:[],claims:[]},
    checked:{citationIds:lead.citationIds,profileIds:lead.profileIds,checks:[],unsupportedReferences:[]},corrected:true};
  if(!count||kept.split(/\s+/).length<8||!lead?.answer&&!kept.startsWith(sentences[0])&&leans.test(kept)||(only?languageOf(kept,lang)!==lang||repeated(input,kept):!responsive(input,kept,lang)))return;
  const candidate={answer:kept,sources:draft.sources,claims:draft.claims.filter(c=>kept.includes(c.quote))};
  const checked=await inspect(input,candidate,lang,score);
  return checked.reason?undefined:{candidate,checked:lead?{...checked,citationIds:[...new Set([...lead.citationIds,...checked.citationIds])],
    profileIds:[...new Set([...lead.profileIds,...checked.profileIds])]}:checked,corrected:!!lead};
}
// Losing the opening of a yes-or-no or how-much answer leaves the question open.
const needed=(question:string,reason:string)=>["measurement","outcome"].includes(reason)&&
  /(?:^|[.!?]\s+)(?:(?:so|and|ok|but|et|donc)[, ]+)?(?:did|do|does|have|has|had|was|were|is|are|how (?:many|much|often)|combien|est-ce|as-tu|avez-vous)\b/iu.test(question);

// A fragment such as "Avant CHANEL." does not tell its own language.
const spokenIn=(input:LlmGenerationInput,lang:Language)=>languageOf(input.question,lang)==="fr"?"fr" as const:"en" as const;
async function inspect(input:LlmGenerationInput,c:Candidate,lang:Language,score?:ScoreSupport,before=""):Promise<Inspection>{
  const plain=plainDegrees(c.answer);
  const {claims,sources,answer}=repairBindings(input,plain===c.answer?c:{...c,answer:plain,claims:c.claims.filter(x=>plain.includes(x.quote))});
  const review=await verifyAnswer(input,answer,sources,lang,score,claims);
  if(review.reason&&boundaries.has(review.reason))return review;
  // The checker above proves sentences from the records and finds their
  // sources. Whether one may be published depends only on serious risks.
  const risk=seriousRisks(input,answer,before,spokenIn(input,lang)).find(Boolean);
  if(risk)return {...review,reason:risk.reason,contradicted:risk.contradicted,foreign:risk.foreign,instead:risk.instead};
  if(!review.reason)return review;
  const ids=sourcesOf(input,answer);
  const owned=new Set((input.owner??ownerFacts).map(f=>f.sourceId));
  return {checks:review.checks,unsupportedReferences:sources.filter(id=>!ids.includes(id)),
    citationIds:ids.filter(id=>!owned.has(id)),profileIds:ids.filter(id=>owned.has(id))};
}
type Inspection=Verification&Pick<Risk,"contradicted"|"foreign"|"instead">;

function release(candidate:Candidate,review:Verification):Visible{
  return {answer:candidate.answer,citationIds:review.citationIds,profileIds:review.profileIds};
}

// The résumé spells it without accents, and drafts copy that.
const spelled=(s:string)=>s.replace(/\bDiplome d['’]Ing[eé]nieur(?: \(MEng\))?/gi,"Diplôme d’Ingénieur");
export async function deliver(input:LlmGenerationInput,json:string,score?:ScoreSupport):Promise<LlmAnswer>{
  if(json.length>64000)throw new ReplyError("size");
  const parsed=Draft.safeParse(parseJson(json));
  if(!parsed.success)throw new ReplyError("schema");
  const {alternative:spare,...raw}=parsed.data;
  const tongue=languageOf(raw.answer,languageOf(input.question))==="fr"?"fr" as const:"en" as const;
  const alternative=spare&&{...spare,answer:pendingDegree(nameTheChat(input,spare.answer),tongue,sentencesOf)};
  const spoken=pendingDegree(shareDeployment(honestYes(input.question,nameTheChat(input,dropInstructions(dropUnasked(input.question,spelled(raw.answer),sentencesOf))),tongue)),tongue,sentencesOf);
  const written=spoken===raw.answer?raw:{...raw,answer:spoken,claims:raw.claims.filter(c=>spoken.includes(c.quote))};
  const requested=languageOf(input.question,languageOf(input.history.at(-1)?.content??""));
  const language=languageOf(written.answer,requested);
  const kind=smallTalk(input);
  if(kind){
    const lang=requested==="fr"?"fr" as const:"en" as const;
    const kept=brief(written.answer,sentencesOf);
    const sound=!!kept&&!(kind==="greeting"&&input.turn===1&&!opensWithHello(kept))&&languageOf(kept,lang)===lang&&!(await inspect(input,{answer:kept,sources:[],claims:[]},lang,score)).reason;
    return {answer:sound?kept:courtesyLine(input,kind,lang),citationIds:[],profileIds:[],language:lang,
      grounding:{path:"direct",excerpts:new Map(),checks:[],unsupportedReferences:[],decisions:[{group:1,reason:"ordinary",outcome:"released"}]}};
  }
  const fixed=undeny(input,written.answer,language==="fr"?"fr":"en");
  const draft=fixed&&fixed.answer.length<=2000?{...written,answer:fixed.answer,claims:written.claims.filter(c=>fixed.answer.includes(c.quote))}:written;
  const review=await inspect(input,draft,language,score);
  const repair=correctionTarget(input);
  const academic=graduatedWith.test(input.question)?undefined:educationReply(input,requested,repair);
  let final=review;
  let visible=release(draft,review);
  let recovery:GroundingResult["recovery"];
  if(fixed&&draft!==written&&!review.reason&&!repeated(input,draft.answer)){
    recovery="corrected";
    visible={answer:draft.answer,citationIds:[...new Set([...fixed.citationIds,...visible.citationIds])],profileIds:[...new Set([...fixed.profileIds,...visible.profileIds])]};
  }
  let alternativeRejected=false;
  if(!review.reason&&missesDegrees(input.question,visible.answer)){
    recovery="record";
    visible=degrees(input,requested==="fr"?"fr":"en");
  }else if(academic && (review.reason || repair || draft.answer!==academic.answer ||
     !review.citationIds.includes(academic.citationIds[0]))){
    visible=academic;
    recovery="record";
  }else if(review.reason || repeated(input,draft.answer)){
    if(alternative && alternative.answer!==draft.answer && responsive(input,alternative.answer,requested)){
      const checked=await inspect(input,alternative,requested,score);
      if(!checked.reason){
        final=checked;
        visible=release(alternative,checked);
        recovery="alternative";
      }
    }
    const shorter=recovery?undefined:await trim(input,draft,review,language,score);
    if(shorter){
      final=shorter.checked;
      visible=release(shorter.candidate,shorter.checked);
      recovery=shorter.corrected||draft!==written?"corrected":"trimmed";
    }
    if(!recovery){
      alternativeRejected=!!alternative;
      visible=reconstruct(input,{...review,reason:!review.reason||openRequest(input.question)&&answerable(input.question)||boundaries.has(review.reason)&&answerable(input.question)&&!asksCareer(input.question)&&!theirProject.test(input.question)?"unsupported":review.reason},requested);
      const reviewed=Object.values(gaps).some(g=>g.includes(visible.answer));
      // The published status of the degrees discloses nothing.
      const risk=reviewed?undefined:boundary(input.question,plainDegrees(visible.answer));
      if(repeated(input,visible.answer) || risk){
        visible=closing(input,requested,!risk);
        if(boundary(input.question,plainDegrees(visible.answer)))visible=closing(input,requested,false);
      }
      recovery=visible.citationIds.length||visible.profileIds.length||review.reason==="identity"?"record":"gap";
    }
  }
  // Cutting a sentence can take one of the degrees with it, and leave the
  // diploma being issued next to the wrong school.
  if(recovery&&recovery!=="record"&&recovery!=="alternative"&&missesDegrees(input.question,visible.answer)){
    recovery="record";
    visible=degrees(input,requested==="fr"?"fr":"en");
  }else{
    // Said on its own, that sentence needs the school before it, and only once.
    const waits=sentencesOf(visible.answer).filter(s=>awaited.test(s)), named=/Centrale|ing[ée]nieur|engineering/i.test(visible.answer);
    let kept=visible.answer;
    for(const s of named?waits.slice(1).filter(s=>s.split(/\s+/).length<15&&!placesIn(s)&&!/\d/.test(s)):waits)kept=kept.replace(s,"").replace(/ {2,}/g," ").replace(/ +\n/g,"\n").trim();
    if(kept)visible={...visible,answer:kept};
  }
  // Nor can one of the overlapping jobs go missing from "your latest job".
  const missed=recovery&&asksRecent(input.question)?missingRecent(visible.answer,requested==="fr"?"fr":"en"):undefined;
  if(missed)visible={answer:visible.answer+" "+missed.answer,citationIds:[...new Set([...visible.citationIds,...missed.citationIds])],profileIds:visible.profileIds};
  // A request for something to try always ends with something to open.
  if(wantsDemo(input.question,input.history.at(-2)?.content)){
    const lang=requested==="fr"?"fr" as const:"en" as const;
    if(!openable.some(d=>visible.answer.includes(d.title))){
      const more=demoReply(input.question,input.history,lang==="fr").content;
      visible=visible.answer.length+more.length<1990&&recovery!=="gap"?{...visible,answer:visible.answer+"\n\n"+more}:{answer:more,citationIds:[],profileIds:[]};
      recovery="record";
    }
    const named=openable.filter(d=>visible.answer.includes(d.title)).map(d=>d.source);
    visible={...visible,citationIds:[...new Set([...visible.citationIds.filter(id=>!openable.some(d=>d.source===id)),...named])]};
  }
  // Whoever asks what they are talking to is always told.
  if(asksIdentity(input.question)&&!disclosesAi(visible.answer)){
    const who=assistantIdentity(requested), alone=input.question.split(/[.!?;]\s+(?=\S)|\b(?:and|et)\b/).length<2;
    const joined=sentencesOf(who)[0]+" "+visible.answer;
    visible=alone||joined.length>2000||recovery==="gap"?{answer:who,citationIds:[],profileIds:[]}:{...visible,answer:joined};
    recovery="record";
  }
  const path=!recovery?"direct":recovery==="gap"?"withheld":"reconstructed";
  const excerpts=new Map<string,string[]>();
  for(const {chunk} of suppliedRecords(input)){
    if(visible.citationIds.includes(chunk.id))excerpts.set(chunk.id,[chunk.text]);
  }
  const sourced=visible.citationIds.length+visible.profileIds.length>0;
  const reason=review.reason??(recovery?(academic?"education":"repeated"):sourced?"sourced":"ordinary");
  return {...visible,language:recovery?requested:language,
    confidence:recovery?"low":undefined,
    grounding:{path,recovery,alternativeRejected,excerpts,checks:final===review&&recovery?[]:final.checks,
      unsupportedReferences:final.unsupportedReferences,
      decisions:[{group:1,reason,outcome:path==="direct"?"released":path}]}};
}

function parseJson(json:string):unknown{
  try{return JSON.parse(json);}catch{throw new ReplyError("schema");}
}

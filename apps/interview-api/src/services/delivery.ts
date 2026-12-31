import { assistantIdentity } from "../../../../interview/identity.js";
import { z } from "zod";
import { ownerFacts, type ScoreSupport } from "@portfolio/interview-core";
import { availableMonth, matchAssignment, verifyAnswer, type Verification } from "./claims.js";
import type { LlmAnswer, LlmGenerationInput } from "./interview-service.js";
import { correctionTarget, completionQuestion, styleTransfer } from "./continuity.js";
import { protectedRequest } from "./sensitive.js";
import { languageOf } from "./language.js";

export const Draft = z.strictObject({
  answer:z.string().trim().min(1).max(2000),
  sources:z.array(z.string()).max(64)
});

export class ReplyError extends Error {
  constructor(readonly code:"schema"|"size"|"incomplete") { super(code); }
}

export type GroundingResult = {
  checks:string[];
  excerpts:Map<string,string[]>;
  decisions:{group:number,reason:string,outcome:string}[];
  unsupportedReferences:string[];
  path:"direct"|"reconstructed"|"withheld";
};

type Language="en"|"fr";
type Gap=Exclude<NonNullable<Verification["gap"]|Verification["reason"]>,"identity">|"improvement";
const gaps:Record<Gap,[string,string]> = {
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
  scope:["I can’t attribute that work to this assignment.","Je ne peux pas rattacher ce travail à cette mission."],
  attribution:["I can’t claim that contribution as mine alone.","Je ne peux pas m’attribuer cette contribution à moi seul."],
  responsibility:["I can’t claim a broader role than that.","Je ne peux pas m’attribuer un rôle plus large."],
  deployment:["I can’t confirm a production rollout beyond that.","Je ne peux pas confirmer de mise en production au-delà de ce stade."],
  adoption:["I can’t confirm wider use in practice.","Je ne peux pas confirmer une utilisation plus large sur le terrain."],
  outcome:["I don’t have a measured result for that work.","Je n’ai pas de résultat mesuré pour ce travail."],
  improvement:["I don’t have a measured improvement against a baseline.","Je n’ai pas de mesure du gain par rapport à une référence."]
};

function careerDirection(input:LlmGenerationInput) {
  const q=input.question.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"");
  if(/\b(?:career|next (?:step|chapter|move) in life|aspirations?|professional goals?|next (?:job|role|position)|carriere|ambitions?|prochain poste|objectifs? professionnels?)\b/.test(q))return true;
  // A short, standalone question about the speaker's future is ambiguous
  // in an ongoing technical discussion. Keep that context authoritative.
  const last=input.history.at(-1)?.content;
  const introduction=last===assistantIdentity("en") || last===assistantIdentity("fr");
  const opening=!input.history.length && !input.journal.earlier.length && !input.journal.omitted;
  return (opening || introduction || input.journal.references.includes("bio:career")) &&
    /\b(?:your next (?:step|move|chapter)|next for you|tes projets|ta prochaine etape|votre prochaine etape|la suite pour (?:toi|vous))\b[ ?!.…]*$/.test(q);
}

// Bind completion to the reviewed education record, never to a clinical
// project at the same institution or to an inferred employment start date.
function educationReply(input:LlmGenerationInput,lang:Language,repair?:string){
  const q=repair??input.question;
  if(!completionQuestion(q))return;
  const records=[...input.evidence,...input.chronology].filter(({chunk})=>chunk.sourceType==="education");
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

// Recovery starts over. No substring, citation or proposed quantity from the
// rejected draft is available here. Never infer a topic from retrieval rank.
function reconstruct(input:LlmGenerationInput, review:Verification, lang:Language) {
  const {question}=input;
  const fr=lang==="fr";
  const citationIds:string[]=[], profileIds:string[]=[];
  if(review.reason==="identity")return {answer:assistantIdentity(lang),citationIds,profileIds};
  let gap:Gap=review.gap??review.reason!;
  // If a draft overpromised while discussing aspirations, answer with
  // an approved preference. Never reinterpret an offer as an aspiration.
  if((gap==="commitment"||gap==="employment"||gap==="status"||gap==="availability") &&
     !protectedRequest(question) && careerDirection(input)){
    const preference=ownerFacts.find(f=>f.public && f.status==="preference" && f.sourceId==="bio:career");
    if(preference)return {answer:preference[lang],citationIds,profileIds:[preference.sourceId]};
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
    const pool=[...input.evidence,...input.chronology];
    // A rejected draft cannot choose the subject of its own replacement.
    const focus=matchAssignment(input,question);
    const facts=[...pool.flatMap(({chunk})=>chunk.facts?.filter(f=>f.origin==="portfolio"&&f.sourceId===chunk.id)??[]),...ownerFacts]
      .filter(f=>f.public && f.assignmentId===focus);
    const improvement=/improv|gain|uplift|better|baseline|accuracy|reduc|lift|amélior|précision|rédu|référence|performance/iu.test(question);
    if ((gap==="outcome"||gap==="measurement") && improvement) gap="improvement";
    const scale=facts.find(f=>f.measurements.some(m=>m.kind==="scale"||m.kind==="scope"));
    const rollout=facts.find(f=>f.status==="deployed" && f.origin==="owner");
    const professional=facts.find(f=>f.origin==="portfolio");
    const stage=["deployment","adoption","location","date"].includes(gap);
    const passage=stage && rollout ? rollout :
      gap==="qualification" ? facts.find(f=>f.status==="completed") :
      gap==="improvement"||gap==="measurement" ? scale : professional;
    if(passage){
      story=passage[lang];
      (passage.origin==="owner"?profileIds:citationIds).push(passage.sourceId);
    }
  }
  // A method question can be answered from the record without implying
  // that the visitor requested a measured impact.
  const method=/\b(?:how did|how do|method|process|steps|comment|démarche|méthode|étapes)\b/iu.test(question);
  const asksResult=/\b(?:result\w*|outcomes?|impact|effects?|how much|how many|combien|résultats?|effets?|gains?)\b/iu.test(question);
  if(story && gap==="outcome" && method && !asksResult)return {answer:story,citationIds,profileIds};
  let limitation=gaps[gap][Number(fr)];
  if(!story){
    if(gap==="responsibility")limitation=fr?"Je ne peux pas confirmer que j’avais cette responsabilité.":"I can’t confirm I held that responsibility.";
    if(gap==="deployment")limitation=fr?"Je ne peux pas confirmer une mise en production.":"I can’t confirm a production rollout.";
    if(gap==="measurement")limitation=fr?"Je n’ai pas de chiffre vérifié pour cette mesure.":"I don’t have a verified figure for that measurement.";
  }
  return {answer:[story,limitation].filter(Boolean).join(" "),citationIds,profileIds};
}

export async function deliver(input:LlmGenerationInput, json:string, score?:ScoreSupport):Promise<LlmAnswer>{
  if(json.length>64000)throw new ReplyError("size");
  let draft:z.infer<typeof Draft>;
  try {draft=Draft.parse(JSON.parse(json));}
  catch {throw new ReplyError("schema");}
  const requested=languageOf(input.question,languageOf(input.history.at(-1)?.content??""));
  const language=languageOf(draft.answer,requested);
  const review=await verifyAnswer(input,draft.answer,draft.sources,language,score);
  const repair=correctionTarget(input);
  const academic=educationReply(input,requested,repair);
  const recovery=academic && (review.reason || repair || draft.answer!==academic.answer ||
    !review.citationIds.includes(academic.citationIds[0])) ? academic : undefined;
  const visible=recovery ?? (review.reason ? reconstruct(input,review,requested)
    : {answer:draft.answer,citationIds:review.citationIds,profileIds:review.profileIds});
  const sourced=visible.citationIds.length+visible.profileIds.length>0;
  const path=!review.reason && !recovery ? "direct" : (sourced || review.reason==="identity") ? "reconstructed" : "withheld";
  const excerpts=new Map<string,string[]>();
  for(const {chunk} of [...input.evidence,...input.chronology]){
    if(visible.citationIds.includes(chunk.id)) excerpts.set(chunk.id,[chunk.text]);
  }
  return {...visible,language:review.reason||recovery?requested:language,
    confidence:review.reason||recovery?"low":undefined,
    grounding:{path,excerpts,checks:review.checks,unsupportedReferences:review.unsupportedReferences,
      decisions:[{group:1,reason:review.reason??(recovery?"education":sourced?"sourced":"ordinary"),outcome:path==="direct"?"released":path}]}};
}

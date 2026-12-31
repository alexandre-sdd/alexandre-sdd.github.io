import { visitorTurns, type MaterialClaim } from "./contract.js";
import type { LlmGenerationInput } from "./interview-service.js";
import { measurementMismatch } from "./grounding.js";

// A visitor can establish the scenario, never the speaker's biography.
// Exclude assistant text even when the exchange has an authorized turn ID.
export async function visitorSupport(input:LlmGenerationInput,claim:MaterialClaim,language:string) {
  const turns=visitorTurns(input);
  const passages=claim.turns.map(turn=>turns.get(turn));
  if(!passages.length||passages.some(text=>!text))return false;
  const evidence=passages.join(". ");
  const tokens=(text:string)=>text.normalize("NFKD").toLowerCase().replace(/\p{M}/gu,"").match(/[\p{L}\d]+/gu)??[];
  const known=new Set(tokens(evidence));
  // Do not infer named places, companies or people from a generic request.
  for(const [name] of claim.quote.matchAll(/\p{Lu}[\p{L}-]+/gu)){
    if(/^(?:You|Your|We|The|There|With|In|For|Given|Assume|Suppose|Vous|Votre|Vos|Nous|Le|La|Les|Il|Dans|Avec|Pour|Tu|Ton|Tes|On)$/.test(name))continue;
    if(tokens(name).some(token=>!known.has(token)))return false;
  }
  if(!/\d/.test(claim.quote)){
    const content=tokens(claim.quote).filter(t=>t.length>=4&&!/^(?:your|have|said|want|with|that|vous|votre|avez|avec|dans|pour)$/.test(t));
    return content.some(t=>known.has(t));
  }
  return !await measurementMismatch(evidence,claim.quote,language,async()=>undefined,language);
}

// Detect independently of model labels. Include memories, motives, recurring
// habits and reported actions that do not mention a project or a number.
const personal=/\b(?:my (?:favou?rite|childhood|(?:grand)?parents?|(?:grand)?mother|(?:grand)?father|sister|brother|uncle|aunt|family|first (?:job|project|internship|teacher|memory)|dream|hobby|passion|reason)|as a (?:child|kid)|growing up|i (?:am a fan of|m a fan of|always|often|usually|regularly|used to|listen to|grew up|remember|struggled|wanted|chose|felt|decided|watch|play|cook|was afraid)|(?:mon|ma|mes) (?:enfance|famille|(?:grand )?mere|(?:grand )?pere|(?:grands )?parents|soeur|frere|oncle|tante|premier\w* (?:stage|emploi|projet|souvenir)|passion|reve)|quand j etais|depuis tout petit|j (?:ecoute|avais|allais|etais|ai grandi)|je (?:voulais|me souviens|joue|cuisine|regarde|fais souvent)|\w+ prefere[e]? (?:est|c est))\b/;
const experience=/\b(?:(?:i|we|alexandre|our team|the team) (?:(?:have|ve|had|once|previously|already|also|personally|actually|never|even|first|just|regularly) )*(?:(?!need)(?:(?:fine|re|pre|co) )?\w+ed|built|made|led|ran|saw|gave|taught|took|did|was|were|won|got|had|wrote|spent|found|knew|went|cut|drove|kept|chose|learnt|began|sang|read|brought|written|shown|given|taken|done|driven|grown)|i (?:m|am) (?:a|an|the) (?:\w+ ){0,2}(?:contributor|maintainer|founder|cofounder|manager|director|author|instructor|teacher)|i (?:have|ve got) (?:a |an |direct )?experience|i (?:m|am) (?:\w+ )?(?:fluent|proficient|skilled|experienced|an expert|expert)|i speak|je parle (?:couramment|anglais|espagnol|\w+ais)|je maitrise|j ai|nous avons|(?<=^|\b(?:et|puis|donc|mais|alors|ensuite|quand|ou|qu|que|dont|la bas|chez \w+|y|nantes|tiffany|sigma|chanel) )on a|alexandre a|je (?!\w*rais|fais)\w+ais|nous \w+ions|mon equipe a|my (?:role|job|work|team|experience|assignment) (?:included|was|involved|covered)|(?:i|we) (?:didn t|haven t|have never)|je n ai jamais)\b/;
const gap=/\b(?:can t|cannot|unable to|don t|do not|no (?:record|evidence|proof)|not documented|ne peux pas|ne sais pas|aucune preuve|pas de preuve|pas documente)\b.{0,45}\b(?:confirm|document|claim|verify|establish|know|point to|whether|if|evidence|confirmer|affirmer|etablir|dire|si)\b/;
const passive=/\b(?:was|were|had|involved|included|resulted|covered|led to|proved|demonstrated|etait|etaient|portait|a permis|a ete|ont ete|a montre|a couvert)\b/;
// Liking a way of working is conversation. A named favourite, a hobby or a
// private memory is biography and needs an approved record.
const taste=/\b(?:i (?:also |really |particularly |do )*(?:love|enjoy|prefer)|j (?:aime|adore)|je prefere)\b/;
const leisure=/\b(?:music\w*|musique|songs?|sing\w*|albums?|bands?|jazz|rap|techno|rock|films?|movies?|cinema|series|novels?|books?|livres?|read\w*|lire|cook\w*|cuisin\w*|dish\w*|food|plats?|eat\w*|manger|restaurants?|sports?|football|soccer|tennis|basketball|running|hik\w*|climb\w*|surf\w*|ski\w*|randonn\w*|travel\w*|voyag\w*|gam(?:es?|ing)|jeux|jouer|play\w*|paint\w*|photograph\w*|theat\w*|danc\w*|beach|plage|family|famille|friends|amis|weekends?|wine|vin|coffee|cafe)\b/;
export function assertion(t:string,anchored:boolean,raw="") {
  if(gap.test(t)||/^(?:i (?:missed|misread|misunderstood|said|meant|got that wrong|was wrong)|j ai (?:mal compris|dit|confondu|eu tort)|je me suis trompe)\b/.test(t)&&!anchored||
     /^(?:if (?:we|i)|si (?:je|j|on)|imagine|suppose)\b/.test(t))return;
  // A habit belongs to the main clause. "Tools that teams use every day" is
  // a description of the tools, "that’s usually where" one of a situation.
  const main=t.replace(/\b(?:that|which|who|where|qui|que|qu|ou) .*$/,"");
  const recurring=/\b(?:i|je|j)\b/.test(main)&&
    /\b(?:every|each|daily|weekly|monthly|often|regularly|usually|chaque|tous les|toutes les|le (?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)|souvent|regulierement|d habitude)\b/.test(main)&&
    !/\b(?:would|i d|could|should|je \w+rais|j \w+rais|je propose|i suggest)\b/.test(t);
  if(taste.test(t)&&(leisure.test(t)||/[^.!?]\s\p{Lu}[\p{L}-]{2,}/u.test(raw)&&!anchored))return "biography";
  if(personal.test(t)||recurring||/\b(?:inspired me|made me want|led me to|m a (?:donne envie|inspire|pousse))\b/.test(t))return "biography";
  if(experience.test(t)||passive.test(t)&&(anchored||
     /\b(?:the study|my study|that project|our project|my internship|the workshop|l etude|mon stage|notre projet|l atelier)\b/.test(t)))return "unsupported";
}

// A repeated excerpt in another sentence cannot cover this occurrence.
export function boundClaim(answer:string,claims:readonly MaterialClaim[],start:number,clause:string){
  const first=start+clause.length-clause.trimStart().length;
  const end=start+clause.trimEnd().length;
  return claims.find(({quote,kind})=>{
    if(kind!=="history"&&kind!=="personal")return false;
    const index=answer.indexOf(quote);
    return index>=0&&index===answer.lastIndexOf(quote)&&index<=first&&index+quote.length>=end;
  });
}

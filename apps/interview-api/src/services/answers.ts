import { career, monthOf, recentWork, ownerFacts, portfolioFacts, type KnowledgeFact, type Position } from "@portfolio/interview-core";
import { normalize } from "./claims.js";
import { visitorTurns } from "./contract.js";
import type { LlmGenerationInput } from "./interview-service.js";

// Plain questions with one true answer on the published page: dates, order,
// who built this chat, what I do, what I want next. Used to replace a wrong or
// evasive sentence, never to route a question away from the model.
type Language="en"|"fr";
export interface Line {kind:string; answer:string; citationIds:string[]; profileIds:string[]; told:RegExp}

const facts=[...portfolioFacts,...ownerFacts].filter(f=>f.public);
export const factOf=(id:string)=>facts.find(f=>f.sourceId===id);
const said=(f:KnowledgeFact,lang:Language,take?:number[])=>{
  const parts=f[lang].split(/(?<=[.!?])\s+/);
  return take?take.map(i=>parts[i]).filter(Boolean).join(" "):f[lang];
};
const from=(kind:string,told:RegExp,answer:string,...used:KnowledgeFact[]):Line=>({kind,told,answer,
  citationIds:used.filter(f=>f.origin==="portfolio").map(f=>f.sourceId),profileIds:used.filter(f=>f.origin==="owner").map(f=>f.sourceId)});

export const month=(s:string,lang:Language)=>new Date(monthOf(s)!).toLocaleDateString(lang,{timeZone:"UTC",month:"long",year:"numeric"});
const place=(p:Position)=>p.employer.split(" – ").at(-1)!.split(",")[0].replace(/ Europe$| Group$/,"");
export function namedPositions(text:string) {
  const t=" "+normalize(text)+" ";
  return career().positions.filter(p=>t.includes(" "+p.key+" "));
}
export function dated(list:Position[],lang:Language) {
  const fr=lang==="fr";
  const spans=list.map(p=>(fr?"chez "+place(p)+" de "+month(p.from,lang)+" à "+month(p.to,lang):
    "at "+place(p)+" from "+month(p.from,lang)+" to "+month(p.to,lang)).replace("chez Nantes University Hospital","au CHU de Nantes"));
  return (fr?"J’étais ":"I was ")+spans.join(fr?", puis ":", then ")+".";
}
export const datesLine=(list:Position[],lang:Language):Line=>({kind:"dates",answer:dated(list,lang),citationIds:list.map(p=>p.sourceId),profileIds:[],
  told:new RegExp(list.map(p=>"(?=[^]*\\b"+p.from.slice(0,3)+"\\w*\\.? "+p.from.slice(-4)+")").join(""),"i")});

/** The latest work, from the published dates and titles. */
/** Recent jobs that a shortened answer no longer names, from the published dates. */
export function missingRecent(answer:string,lang:Language):Line|undefined {
  const fr=lang==="fr", list=recentWork().filter(p=>!new RegExp(p.key,"i").test(answer));
  if(!list.length||list.length===recentWork().length)return;
  const items=list.map(p=>place(p)+" ("+p.role.split(/,| \(/)[0]+", "+(fr?"de ":"")+month(p.from,lang)+(fr?" à ":" to ")+month(p.to,lang)+")");
  return {kind:"recent",answer:(fr?"J’ai aussi travaillé avec ":"I also worked with ")+items.join(fr?" et ":" and ")+".",citationIds:list.map(p=>p.sourceId),profileIds:[],told:/$^/};
}
/** The same count of jobs, with the one that the reply goes on to describe. */
export function severalRecent(key:string,lang:Language):Line {
  const fr=lang==="fr", list=recentWork(), p=list.find(x=>x.key===key);
  if(!p||list.length<2)return recentLine(lang);
  const n=(fr?["deux","trois","quatre"]:["two","three","four"])[list.length-2]??String(list.length);
  const dates=(fr?"de ":"from ")+month(p.from,lang)+(fr?" à ":" to ")+month(p.to,lang);
  return {kind:"recent",answer:fr?`Mes ${n} expériences les plus récentes se chevauchent. L’une d’elles était chez ${place(p)}, ${dates}.`:
    `My ${n} most recent roles overlapped. One of them was at ${place(p)}, ${dates}.`,citationIds:list.map(x=>x.sourceId),profileIds:[],told:/$^/};
}
export function recentLine(lang:Language):Line {
  const fr=lang==="fr", list=recentWork();
  const items=list.map(p=>place(p)+" ("+p.role.split(/,| \(/)[0]+", "+(fr?"de ":"")+month(p.from,lang)+(fr?" à ":" to ")+month(p.to,lang)+")");
  return {kind:"recent",answer:(fr?"Mes expériences les plus récentes : ":"Most recently I worked with ")+items.slice(0,-1).join(", ")+(fr?" et ":" and ")+items.at(-1)+".",
    citationIds:list.map(p=>p.sourceId),profileIds:[],told:new RegExp(list.map(p=>"(?=[^]*\\b"+p.key+")").join(""),"i")};
}

const who=/\b(?:you|your|yourself|alexandre|alex|he|his|tu|t|ton|ta|toi|vous|votre|il)\b/;
const chat=/\b(?:ai lexandre|(?:this|the|ce|cet|cette) (?:chat|site|page|website|bot|assistant|interview|entretien|tool|project|projet))\b/;

export function directLines(input:LlmGenerationInput,lang:Language):Line[] {
  // "Thanks for the dates." is not a question about dates.
  const fr=lang==="fr", raw=input.question.replace(/^\s*(?:thanks|thank you|merci)[^.!?]*[.!?]\s*(?=\S)/i,""), q=normalize(raw);
  const earlier=[...visitorTurns(input)].filter(([n])=>n<input.turn).sort(([a],[b])=>a-b).map(([,t])=>t);
  const lines:Line[]=[];
  const advice=/\b(?:should i|my|our|mon|ma|mes|notre|nos|we|nous)\b/.test(q);
  const personal=who.test(q)&&!/\b(?:should i|would you do|feriez|ferais)\b/.test(q);

  if(chat.test(q)&&/\b(?:built?|build|made?|make|wrote|write|coded?|code|created?|develop\w*|construit\w*|fait|cree|program\w*)\b/.test(q)&&(personal||/\b(?:who|qui)\b/.test(q))){
    const f=factOf("project:ai-lexandre:summary");
    if(f)lines.push(from("built",/\b(?:i|alexandre|he|j[’']ai|il a) (?:\w+ ){0,2}(?:built|designed|made|created|wrote|construit|développé|conçu)\b/i,said(f,lang,[0,2]),f));
  }

  // Dates and order come from the page, for the employers named or, on a
  // short follow-up, for the list that was just discussed.
  const wantsDates=/\b(?:dates?|start and end|(?:when|quand) (?:were|was|did|have|es|etais|etiez|as|avez) (?:\w+ ){0,3}?(?:at|chez|a|au|work\w*|join\w*|leave|travaill\w*)|how long (?:were|did) (?:you|alexandre|he) (?!spend|take|save)|combien de temps (?:etes vous|es tu|avez vous|as tu) (?:reste|travaille|ete|passe))\b/.test(q)&&!/\b(?:start date|date de (?:debut|naissance)|available|disponible|birth)\b/.test(q);
  const wantsOrder=/\b(?:before|after|order|chronolog\w*|avant|apres|ordre)\b/.test(q);
  const firstJob=/\b(?:first|premier|tout premier|premiere) (?:\w+ ){0,3}?(?:job|role|internship|position|boulot|stage|poste|emploi|experience)\b/.test(q)&&personal&&!advice&&!/\b(?:how|why|comment|pourquoi|decroch\w*|landed?|obtenu|surpr\w*|chang\w*|refa\w*|redo|learn\w*|appris|like|think)\b/.test(q);
  let named=namedPositions(raw);
  if(!named.length&&(wantsDates||wantsOrder)&&q.split(" ").length<=12&&!advice&&
     /\b(?:compan\w+|employers?|jobs?|work experience|roles?|experience|entreprises?|employeurs?|postes?|parcours)\b/.test(normalize(earlier.slice(-2).join(" "))))named=career().positions;
  if(named.length&&(wantsDates||wantsOrder&&named.length>1))lines.push(datesLine(named,lang));
  else if(firstJob){
    const p=career().positions[0];
    lines.push({...datesLine([p],lang),answer:(fr?"Mon premier poste en data était chez "+place(p)+", de ":"My first data role was at "+place(p)+", from ")+
      month(p.from,lang)+(fr?" à ":" to ")+month(p.to,lang)+"."});
  }

  if(personal&&!advice&&/\b(?:manag(?:ed?|ing)|led|lead|supervis\w*|encadr\w*|gere|dirige) (?:\w+ ){0,3}?(?:teams?|people|anyone|staff|engineers|equipes?|personnes|gens)\b|\b(?:direct reports?|people management|management experience|experience (?:de|en) management)\b/.test(q)){
    const [m,mentor,club]=["bio:management","bio:mentoring","bio:club"].map(factOf);
    if(m&&mentor&&club)lines.push(from("managing",/\bclub\b|\bmentor|accompagné d/i,[said(m,lang,[0]),said(club,lang,[1]),said(mentor,lang)].join(" "),m,club,mentor));
  }
  if(!advice&&/\b(?:right to work|work (?:permit|authori[sz]ation)|authori[sz]ed to work|visa|sponsor\w*|droit de travailler|permis de travail|autorisation de travail)\b/.test(q)&&!career().workAuthorizationPublished)
    lines.push({kind:"visa",told:/\be-?mail\b/i,answer:fr?"Pour l’autorisation de travail, le mieux est de voir ça par e-mail.":"Work authorization is best settled by email.",citationIds:[],profileIds:[]});
  if(/\b(?:notice period|preavis)\b/.test(q)||personal&&/\b(?:when|how soon|quand|date de debut|start date)\b/.test(q)&&/\b(?:start|join|available|commencer|disponible|debut\w*)\b/.test(q)){
    const at=career().availability;
    if(monthOf(at)&&!/\b(?:did|were|as tu|avez vous)\b/.test(q))lines.push({kind:"available",told:new RegExp(month(at,lang),"i"),citationIds:["overview:availability"],profileIds:[],
      answer:fr?"J’ai indiqué "+month(at,lang)+" comme mois de disponibilité à temps plein.":"I listed "+month(at,lang)+" as my full-time availability."});
  }
  if(/\b(?:resume|cv|curriculum|reach|contact\w*|email|joindre|move forward|next steps?|ecrire)\b/.test(q)&&/\b(?:where|how|get|see|send|can i|could i|what s|ou|comment|obtenir|puis je|voir)\b/.test(q)&&!/\b(?:my|on a|mon) (?:\w+ )?(?:resume|cv)\b|\b(?:put|mettre|mettrais)\b/.test(q)&&!/\b(?:technical|project|implementation|projet) next step/.test(q)&&!(wantsDates&&named.length))
    lines.push({kind:"contact",told:/\be-?mail\b/i,citationIds:[],profileIds:[],answer:fr?"Mon CV et mon adresse e-mail sont accessibles depuis cette page. L’e-mail est le meilleur moyen de me joindre directement.":
      "My résumé and email link are both on this page. Email is the best way to reach me directly."});

  // "Did you ever disagree?" with nothing on record. Say so in one line.
  if(personal&&!advice&&/\b(?:did|have|has|as tu|avez vous|ever|deja|a t il eu)\b.*\b(?:disagree\w*|push(?:ed)? back|conflicts?|argue\w*|clash\w*|desaccords?|conflits?)\b/.test(q)&&!facts.some(f=>/disagreed/.test(f.en)&&(named.length?named.some(p=>f.en.includes(place(p))):f.assignmentId==="student-club"&&/\bclub\b/.test(q)))&&/\b(?:them|they|those|finance|client|team|eux|equipe)\b/.test(q))
    lines.push({kind:"friction",told:/disagree|désaccord/i,citationIds:[],profileIds:[],answer:fr?"Je n’ai pas de désaccord précis à vous citer là-dessus.":"I don’t have a specific disagreement with them to describe."});

  // "They only speak French, is that a problem?"
  if(!advice&&/\b(?:french|francais|francophones?|anglais|english)\b/.test(q)&&/\b(?:only|speak|speaks|speaking|in french|en francais|language|langue|parle\w*|seulement|que)\b/.test(q)&&/[?]|\b(?:issue|problem|ok|fine|can you|probleme|souci)\b/i.test(raw)&&!/\b(?:class|lesson|translate|traduire|traduis)\b/.test(q))
    lines.push({kind:"language",told:/\b(?:native|natif|natively|langue maternelle|first language|bilingu|fluent)/i,citationIds:[],profileIds:[],answer:fr?"Aucun souci, le français est ma langue maternelle.":"No problem, French is my native language."});

  // Who was guided, and what was hard, are both on record.
  if(personal&&!advice&&/\b(?:mentor\w*|guided?|trained|coach\w*|who did you (?:help|guide)|accompagne\w*|encadre\w*|forme)\b/.test(q)&&!lines.some(l=>l.kind==="managing")){
    const mentor=factOf("bio:mentoring");
    if(mentor)lines.push(from("mentoring",/\bintern|stagiaire/i,said(mentor,lang),mentor));
  }
  if(personal&&!advice||/\b(?:le plus difficile|hardest|trickiest|toughest)\b/.test(q)&&!advice){
    if(/\b(?:hard|hardest|difficult\w*|difficile|tricky|trickiest|tough|toughest|challeng\w*|delicat\w*|complique\w*)\b/.test(q)&&!/\b(?:would|pour moi|for me|for us)\b/.test(q)){
      const about=normalize([raw,...earlier.slice(-3)].join(" ")), f=factOf(/\b(?:tiffany|price|prices|pricing|prix)\b/.test(about)?"bio:feedback":"bio:craft-discussions");
      if(f)lines.push(from("difficulty",/\b(?:challenged|clarif\w+|stepped in|recentr\w+|interrogé)\b/i,(f.sourceId==="bio:feedback"?"":lang==="fr"?"Le point délicat, c’était de s’accorder sur les règles. ":"The delicate part was agreeing on the rules. ")+said(f,lang),f));
    }
  }

  const next=/\b(?:what s|whats|what is|what are you \w+|(?:want|like|hope|hoping) to do) next\b|\bnext for (?:you|alexandre|him)\b|\bla suite pour (?:toi|vous)\b|\b(?:kind|type|genre) (?:of|de) (?:job|work|role|poste|travail) (?:\w+ ){0,4}(?:want|after|looking|next|cherch\w+)\b|\bwhat job (?:\w+ ){0,3}want\b/;
  if(personal&&!advice&&next.test(q)){
    const f=factOf("bio:career");
    if(f)lines.push(from("next",/forward deployed/i,said(f,lang,[0,1]),f));
  }
  if(personal&&!advice&&/\bwhat (?:do|does) (?:you|alexandre|he) (?:actually |really )?do\b(?! (?:about|if|when|with|to|for|in your|outside|on|after))|\bwhat (?:is|s) it (?:that )?(?:you|he|alexandre) do(?:es)?\b|\bwhat your job is\b|\bwhat s your job\b|\b(?:tu fais|vous faites) quoi (?:dans la vie|exactement)\b/.test(q)){
    const f=factOf("experience:2");
    // The French sentence renders the published "about" line.
    if(f)lines.push({...from("job",/\b(?:data scien|decision tool|messy data|outils d[’']aide)/i,(fr?
      "Je transforme de gros volumes de données commerciales, financières et opérationnelles en outils d’aide à la décision, entre data science, ingénierie IA et optimisation. Par exemple : ":
      career().about+" For example: ")+said(f,lang,[0]),f),citationIds:["overview:profile",f.sourceId]});
  }

  if(personal&&!advice&&!named.length&&!/\b(?:projects?|projets?|degrees?|diplom\w*)\b/.test(q)&&(lines.some(l=>l.kind==="job")||
     /\b(?:latest|(?:most )?recent(?:ly)?|lately|these days|currently|right now|dernier|derniere|recent\w*|recemment|dernierement|actuellement|en ce moment)\b/.test(q)&&/\b(?:jobs?|roles?|work\w*|experiences?|positions?|internship|doing|done|do|postes?|stages?|emploi|travail\w*|fait|fais|faites)\b/.test(q)))
    lines.push(recentLine(lang));

  // "Did it rise or fall?" asks for a direction. Only what the study can
  // support is on record, so say that and not "I have no figure".
  const topic=normalize([raw,...earlier.slice(-4)].join(" "));
  if(/\b(?:tiffany|price|prix)\b/.test(topic)&&!advice&&!/\bhow many|combien\b/.test(q)&&/\b(?:demand|sales|revenue|units|demande|ventes)\b/.test(q)&&/\b(?:direction|go up|goes up|went|drop\w*|hold|held|mixed|rise|rose|fall|fell|recover\w*|happens?|happened|react\w*|baiss\w*|augment\w*|remont\w*|evolu\w*|reagi\w*)\b/.test(q)&&!namedPositions(raw).some(p=>p.key!=="tiffany"))
    lines.push({kind:"direction",told:/(?:respond|react|réagi)\w* differently|différemment/i,citationIds:["experience:0"],profileIds:[],answer:fr?
      "Je ne peux pas donner une seule direction. Pour un même changement de prix, les unités vendues et le chiffre d’affaires peuvent réagir différemment, et les promotions ou la saison brouillent la lecture. D’où l’intérêt de regarder par marché et par gamme.":
      "There isn’t one direction I can give you. Units and revenue can respond differently to the same price change, and promotions or seasonality blur the picture. That’s why I looked market by market and segment by segment."});
  return lines;
}

const denial=/\b(?:(?:do not|don t|haven t|have not|have no|without) (?:\w+ ){0,4}?(?:have|basis|detail|details|record|records|information|dates?|source|range|figure|status|ranges)|(?:can t|cannot|can not|unable to|shouldn t|couldn t) (?:\w+ ){0,3}?(?:say|give|tell|confirm|attribute|share|answer)|not (?:specified|listed|supplied|published|documented)|n ai (?:pas|aucun\w*)|ne (?:peux|sais) pas|only have)\b/;
/** Does this sentence say that something is missing or unknown? */
export const denies=(sentence:string)=>denial.test(normalize(sentence));
export function deniesBuilding(sentence:string) {
  const t=normalize(sentence);
  return /^(?:no|non)\b/.test(t)||denies(sentence)||/\b(?:didn t|did not|wasn t|not|n ai pas|n a pas) (?:\w+ ){0,3}?(?:build|built|write|wrote|made|make|construit|developpe)\b/.test(t);
}

const permit=/\b(?:right to work|work (?:permit|authori[sz]ation)|authori[sz]ed to work|visas?|sponsor\w*|citizen\w*|legally|immigration|droit de travailler|permis de travail|autorisation de travail)\b/;
export const authorizationAsked=(question:string)=>permit.test(normalize(question));
/** Work authorization is never the answer to another question. */
export function dropUnasked(question:string,answer:string,sentencesOf:(s:string)=>string[]) {
  if(authorizationAsked(question)||!permit.test(normalize(answer)))return answer;
  let out=answer;
  for(const s of sentencesOf(answer)){
    if(!/\bwork authori|\bvisa\b|autorisation de travail/i.test(s)||!/e-?mail/i.test(s))continue;
    // Keep the other half of a mixed sentence.
    const half=s.replace(/,? (?:and|et) (?:if )?(?:work authori[sz]ation|l[’']autorisation de travail|the visa)[^.;]*(?=[.;]|$)/i,"");
    out=out.replace(s,half!==s&&!permit.test(normalize(half))?half:"");
  }
  out=out.replace(/[ \t]{2,}/g," ").replace(/ +\n/g,"\n").replace(/\n +/g,"\n").trim();
  return out.split(" ").length>=4?out:answer;
}

// ---- Wording that code can put right without losing the sentence ----
const solo=/\b((?:I|[Hh]e|Alexandre)(?:[’']ve| have| has)?(?: (?:also|then|personally))? (?:(?:designed|built|created|developed|made)(?:,| and| then|, and)* ){0,3}(?:designed |built |created |developed )?)(deployed|shipped|launched)\b(?! with)/g;
const soloFr=/\b([Jj][’']ai |[Ii]l a )((?:(?:conçu|construit|créé|développé)(?:,| et| puis)* ){0,3})(déployé|lancé)(?!\p{L})/gu;
const plainForm:Record<string,string>={deployed:"deploy",shipped:"ship",launched:"launch"};
/** Deployment was shared. Say so in place. */
export const shareDeployment=(answer:string)=>answer.replace(solo,(_,lead,verb)=>lead+"helped "+plainForm[verb])
  .replace(soloFr,(_,who,lead,verb)=>who+lead+"aidé à "+(verb==="lancé"?"lancer":"déployer"))
  // Engineers checked the code. Who helped with the deployment is not recorded.
  .replace(/(\bdeploy(?:ed)?(?: \w+){0,4}? (?:alongside|(?:along |together )?with(?: (?:the )?help (?:from|of))?)) (?:the |some )?(?:other |senior )*engineers(?: on the team| on my team)?/g,"$1 others")
  .replace(/(déployer(?: [\p{L}’']+){0,4}? avec(?: l[’']aide)?) (?:d[’']autres |des |les autres |de )ingénieurs(?: de l[’']équipe)?/gu,"$1 d’autres personnes");

/** "Are you really Alexandre?" needs the plain answer about who is typing. */
export const asksWho=(question:string)=>/\b(?:are you|is this|is that|am i|es tu|etes vous|suis je|est ce|c est|you re|parle a|talking to|speaking (?:to|with))\b.{0,40}\b(?:real|human|humain|bot|robot|ai|ia|person|personne|alexandre|chatgpt)\b|\btyping\b/.test(normalize(question));
const instructed=/(?:[;,:]\s*(?:so |and |but |donc |et |mais )?|(?<=^|[.!?…]\s+))(?:I (?:should(?:n[’']t| not)|must(?:n[’']t| not)|(?:am|[’']m) not (?:supposed|allowed) to) (?:state|claim|present|describe|call|say|list)|je ne (?:dois|devrais|peux) pas (?:l[ea’'] ?)?(?:dire|présenter|affirmer|déclarer|indiquer)|je ne l[ea] (?:dirais|présenterais) pas|do not state|ne pas (?:dire|affirmer))(?![\p{L}])[^.;!?]*(?:awarded|received|held|issued|obtained|obtenue?|délivrée?|reçue?|remise?)[^.;!?]*[.;!?]?/giu;
/** An instruction about the degree, repeated to the visitor, is not an answer. */
export const dropInstructions=(answer:string)=>{
  const out=answer.replace(instructed,m=>/^[;,:]/.test(m)&&/[.;!?]$/.test(m)?m.at(-1)!:"").replace(/[ \t]{2,}/g," ").trim();
  return out.split(" ").length>=4?out:answer;
};

const gained=/\b(?:did|has|have|a t|est ce que) .*\b(?:sav(?:e|ed|ing) (?:\w+ ){0,6}(?:time|work|hours?|days?|money|effort)|(?:cut|reduced?|speed|sped|improved?) (?:\w+ ){0,5}(?:time|work|hours?|cost\w*|effort|up|errors?)|pay off|paid off|(?:fait )?gagn\w+ (?:\w+ ){0,3}temps|reduit|ameliore)\b/;
const persuaded=/\b(?:did|have|has|as tu|avez vous|ever|deja)\b.*\b(?:win over|won over|w[io]n (?:\w+ ){1,4}over|convince\w*|persuade\w*|convaincre|convaincu\w*)\b/;
/** A "yes" to a result or a persuasion that no fact records. Keep the rest. */
export function honestYes(question:string,answer:string,lang:Language) {
  const q=normalize(question), result=gained.test(q);
  if(!result&&!persuaded.test(q)||/\b(?:would|could|will)\b/.test(q))return answer;
  const rest=answer.replace(/^(?:Yes|Yeah|Yep|Oui|Absolutely|Definitely)\b(?:[^\p{L}]+|$)/iu,"");
  if(rest===answer)return answer;
  const start=result?(lang==="fr"?"Ça n’a pas été mesuré.":"That wasn’t measured."):
    (lang==="fr"?"Je ne peux pas dire si quelqu’un a changé d’avis.":"I can’t say whether anyone changed their mind.");
  return (start+" "+rest.replace(/^\p{Ll}/u,c=>c.toUpperCase())).trim();
}

const small=new Set("what when where which who how did does was were have has had the you your and that this with for from about they them their there then any some tell give more really actually exactly quel quelle quels quelles comment avez vous est sont les des une dans pour avec chez que qui quoi aux sur pas plus".split(" "));
const stems=(s:string)=>[...new Set(normalize(s).split(" ").filter(w=>w.length>=4&&!small.has(w)).map(w=>w.slice(0,5)))];
/** The reviewed fact that shares most with the question, inside one piece of
 * work when the exchange has one. */
export function matchingFact(input:LlmGenerationInput,assignments:string[],enough=.75):KnowledgeFact|undefined {
  const asked=stems(input.question).filter(w=>!career().positions.some(p=>p.key.startsWith(w)));
  if(asked.length<2)return;
  const heard=input.history.filter(m=>m.role==="assistant").map(m=>m.content).join("\n");
  const best=facts.filter(f=>(!assignments.length||assignments.includes(f.assignmentId))&&!heard.includes(f.en)&&!heard.includes(f.fr))
    .map(f=>({f,n:asked.filter(w=>stems(f.en+" "+f.fr).includes(w)).length})).sort((a,b)=>b.n-a.n)[0];
  return best&&best.n>=2&&best.n/asked.length>=enough?best.f:undefined;
}

import { identifyAssistant } from "../../../../interview/identity.js";
import { languageOf } from "./language.js";
import type { LlmGenerationInput } from "./interview-service.js";

function visitorStatements(input:LlmGenerationInput) {
  const turns = new Map(input.journal.earlier.map(x => [x.turn,x.text]));
  const first = input.turn - input.history.length/2;
  for (const [i,m] of input.history.entries()) {
    if (m.role === "user") turns.set(input.journal.recentTurns?.[Math.floor(i/2)] ?? first + Math.floor(i/2),m.content);
  }
  turns.set(input.turn,input.question);
  return turns;
}

// A reading aid for the model, never evidence. Labels point to visible visitor
// turns only. Keep the full history authoritative for wording and chronology.
export function dialogueContext(input: LlmGenerationInput) {
  const turns = visitorStatements(input);
  turns.delete(input.turn);
  const recent = [...turns.keys()].sort((a,b) => b-a).map(turn => ({
    turn,
    ...(input.journal.earlier.some(item => item.turn === turn && item.unanswered) && {unanswered:true}),
    inferred: [...new Set(input.journal.labels?.filter(l => l.turn === turn).map(l => l.kind))]
  }));
  const focus = new Set(recent.slice(0, 1));
  for (const row of recent) {
    if (row.inferred.some(k => k === "correction" || k === "exclusion")) focus.add(row);
  }
  for (const row of recent) {
    if (row.inferred.some(k => k !== "question")) focus.add(row);
  }
  return [...focus].slice(0, 4).sort((a,b) => a.turn - b.turn).map(row => {
    const quote = turns.get(row.turn)!;
    // Do not truncate a correction. Refer back to the full turn instead.
    return quote.length <= 240 ? {...row, quote} : row;
  });
}

type Limits = { sentences?: number, words?: number, bullets?: number };
const counts = new Map<string, number>();
for (const names of ["one two three four five six seven eight nine ten", "un deux trois quatre cinq six sept huit neuf dix"]) {
  names.split(" ").forEach((word, i) => counts.set(word, i + 1));
}
counts.set("une", 1);
counts.set("a", 1);

// Only explicit presentation instructions. Do not treat unrelated quantities,
// quoted text, minima, ranges or negated format requests as output ceilings.
export function limits(question: string): Limits {
  const result: Limits = {};
  const request = question.toLowerCase().replaceAll("’", "'").replace(/"[^"]*"|“[^”]*”|«[^»]*»/gu, " ");
  const pattern = /\b(\d{1,4}|[a-z]+)\s+(?:(?:single|short|brief|seule?|courtes?|brèves?)\s+)?(sentences?|phrases?|words?|mots?|bullets?(?: points?)?|puces?|points?)\b/gu;
  for (const match of request.matchAll(pattern)) {
    const count = counts.get(match[1]) ?? Number(match[1]);
    if (!count || (match[1] === "a" && !match[0].startsWith("a single "))) continue;
    const before = request.slice(0, match.index).trimEnd();
    const after = request.slice(match.index! + match[0].length).trimStart();
    const negated = /\b(?:not|don't|never|avoid|minimum|at least|pas(?! plus de)|sans|jamais|au moins)\b[^.!?\n,]{0,40}$/u.test(before);
    const range = /\w+\s*[-–à]$|\b(?:or|ou)$|\d+ to$/u.test(before);
    if (negated || range ||
        /^(?:minimum|at least|or more|au moins|ou plus|each|per|par|chacun)\b/u.test(after)) continue;
    const exclusive = /\b(?:under|less than|fewer than|moins de)$/u.test(before);
    const cue = /\b(?:in|en|use|give me|give us|keep it to|limit (?:it|your answer) to|pas plus de|exactly|only|just|at most|no more than|maximum of|au maximum|au plus|maximum de|seulement|exactement)$/u.test(before);
    const suffix = /^(?:only|max(?:imum)?|or less|or fewer|please|seulement|au maximum|au plus|ou moins|s'il (?:te|vous) plaît)\b/u.test(after);
    if (/^points?$/u.test(match[2]) && !/\b(?:in|en)$/u.test(before)) continue;
    const standalone = (!before || /[.!?:,]$/u.test(before)) && (!after || /^[.!?:,]|^(?:on|sur|about)\b/u.test(after));
    if (!exclusive && !cue && !suffix && !standalone) continue;
    const value = count - Number(exclusive);
    if (value < 1) continue;
    const unit = match[2];
    const key = /^(?:sentence|phrase)/u.test(unit) ? "sentences" : /^(?:word|mot)/u.test(unit) ? "words" : "bullets";
    result[key] = value;
  }
  return result;
}

// A complaint about an earlier answer is not a request for the project it
// names. Resolve the last substantive visitor request, including public gaps.
const fold=(s:string)=>s.normalize("NFD").toLowerCase().replace(/\p{M}/gu,"").replace(/[’']/g," ");
const complaint=/\b(?:not what i (?:asked|meant)|didn t (?:answer|ask)|missed (?:my|the) (?:point|question)|off topic|wrong (?:answer|topic)|you (?:are |re )?(?:wrong|f(?:ai|ia)l(?:ing|ed)?|lost)|try again|hors sujet|pas (?:ma question|ce que j ai demande)|tu (?:te trompes|reponds a cote))\b/;
// A nudge or a definition after a reply that never came asks for that reply.
// Only a public gap immediately before it counts. An answered turn followed by
// "do it" is an ordinary instruction and stays with the model.
const nudge=/^(?:please |ok |okay |yes |well |so |then |oui |bon |alors |et )*(?:do it|do so|do that|go ahead|go on|go for it|yes|yes please|please|please do|sure|ok|okay|and|so|well|answer|answer (?:it|me|that|the question|my question)|just answer(?: it| me)?|retry|again|tell me|tell me anyway|vas y|allez y|fais le|faites le|oui|d accord|reponds|repondez|reponds moi|repondez moi|essaie encore|reessaie|reessayez|encore)(?: please| then| now| anyway| stp| svp| s il te plait| s il vous plait)*$/;
const definition=/^\s*[\p{L}\d .\/&-]{1,40}(?:\s*(?:=|:)\s*|\s+(?:means|stands for|is short for|signifie|veut dire)\s+)[\p{L}\d '’&\/-]{2,80}[.!]?\s*$/iu;
const plain=(s:string)=>fold(s).replace(/[^\p{L}\d]+/gu," ").trim();
export function retryTarget(input:LlmGenerationInput){
  const again=(s:string)=>nudge.test(plain(s)) || definition.test(s);
  if(!again(input.question))return;
  const gaps=new Map(input.journal.earlier.filter(e=>e.unanswered).map(e=>[e.turn,e.text]));
  for(let turn=input.turn-1;gaps.has(turn);turn--){
    const text=gaps.get(turn)!;
    if(!again(text) && !complaint.test(fold(text)))return text;
  }
}
// Search with the visitor's expansion of a term as well as the question.
export function requestText(input:LlmGenerationInput){
  const target=correctionTarget(input);
  if(!target || !retryTarget(input))return target??input.question;
  const defined=[...visitorStatements(input)].filter(([,text])=>definition.test(text)).map(([,text])=>text);
  return [target,...defined.slice(-2)].join(" ");
}
export function correctionTarget(input:LlmGenerationInput){
  const retry=retryTarget(input);
  if(retry)return retry;
  const q=fold(input.question);
  if(!complaint.test(q)||q.split(/\s+/).length>24)return;
  // A new explicit question after the complaint takes precedence.
  if(/[.!?]\s*(?:when|what|how|where|quand|comment|quel)\b/.test(q)||/\b(?:instead|rather|plutot|i asked (?:about|when|where|how|what))\b/.test(q))return;
  return [...visitorStatements(input)].sort(([a],[b])=>b-a)
    .find(([turn,text])=>turn<input.turn && !complaint.test(fold(text)))?.[1];
}

export function completionQuestion(question:string){
  const q=fold(question);
  return q.length<130 && !/[?!.]\s*\w/.test(q) && /\b(?:graduat(?:e|ed|ing|ion)|finish(?:ing)? (?:your |the )?(?:degree|studies|master s|program)|fin (?:de |des |d )?(?:tes |vos |mes )?(?:etudes|master)|diplome|diplomee)\b/.test(q)
    && /\b(?:when|date|month|year|day|already|have you graduated|did you graduate|quand|mois|annee|deja)\b/.test(q)
    && !/\b(?:after|before|since|until|once|apres|avant|depuis|if|si|and|et|job|start|work|available|disponible|they|my|their|students|team|class|school year|thesis|advice|admission|apply|applications?|programs|ceremonies|admissions|high school|friend|brother|sister|phd|bachelor|doctorat|licence)\b/.test(q);
}

export function styleTransfer(question:string){
  return /\b(?:(?:same|similar) (?:style|tone|format|way|voice)|(?:meme|ce) (?:style|ton|format)|meme maniere|comme (?:ca|avant))\b/.test(fold(question));
}

const switchTopic = /\b(?:new (?:topic|subject|question)|different (?:topic|subject)|change of subject|switch(?:ing)? (?:topics?|gears|to)|unrelated|autre (?:sujet|question)|changeons de sujet|passons a|rien a voir)\b/;
const returnTo = /\b(?:back to|return(?:ing)? to|revisit|earlier question|revenons (?:a|au|aux|sur)|retour (?:a|au|aux|sur)|reprenons)\b/;
const revision = /\b(?:correction|actually|instead|no longer|scratch that|replace|i meant|already (?:chosen|selected|decided)|rather than|not .* but|en fait|finalement|plutot|desormais|au lieu|deja (?:choisi|selectionne|decide)\w*|je (?:corrige|remplace|change)|ne .{0,32}plus)\b/;
const comparison = /\b(?:compare|comparing|versus|vs|either|or|comparer|comparez|comparons|entre|ou)\b/;
const followUp = /\b(?:it|that|this|those|these|there|they|them|its|then|same|earlier|first|second|one|next|personally|yourself|cela|ca|celui|celle|ces|ensuite|premier|deuxieme|precedent|meme|personnellement)\b|^(?:and|et|more|explain|elaborate|continue|why|pourquoi|precisez|developpe)\b/;
const generic = new Set("about with your from what when where which that this back return earlier question tell have would could should were revenons retour dans pour avec vous votre comment quel quelle quelles quels sur cette".split(" "));
function keywords(text:string) {
  return new Set((text.match(/[a-z0-9]{4,}/g) ?? []).filter(word=>!generic.has(word)));
}

// References in the legacy wire format have no originating turn. A return
// therefore uses the matching visitor wording, never the intervening IDs.
function thread(input:LlmGenerationInput) {
  const turns = [...visitorStatements(input)].sort(([a],[b])=>a-b)
    .map(([turn,text])=>({turn,text,q:fold(text)}));
  const active: typeof turns = [];
  const archived: (typeof turns)[] = [];
  let returned: string|undefined;
  for (const row of turns) {
    if (returnTo.test(row.q)) {
      const words = keywords(row.q);
      const scores = [...archived,active].map(group=>({
        group, score:group.reduce((n,r)=>n+[...keywords(r.q)].filter(w=>words.has(w)).length,0)
      })).sort((a,b)=>b.score-a.score);
      const match = scores[0];
      if (!match.score || match.score===(scores[1]?.score??0)) {
        // An ambiguous return should not silently revive a recent project.
        archived.push(active.splice(0));
      } else {
        if (row.turn===input.turn) returned=match.group.slice().reverse().find(r=>[...keywords(r.q)].some(w=>words.has(w)))?.text;
        if (match.group!==active) {
          archived.splice(archived.indexOf(match.group),1);
          archived.push(active.splice(0));
          active.push(...match.group);
        }
      }
    } else if (switchTopic.test(row.q) || identifyAssistant(row.text)) {
      archived.push(active.splice(0));
    }
    active.push(row);
  }
  return {turns,active,returned};
}

export function retrievalHints(input:LlmGenerationInput):{previousQuestion?:string,referenceIds:string[]} {
  const {active,returned} = thread(input);
  const current = active.at(-1)!;
  const previous = active.at(-2);
  const q = current.q;
  const empty = {referenceIds:[]};
  if (switchTopic.test(q) || identifyAssistant(input.question)) return empty;
  const target = correctionTarget(input);
  if (target) return {previousQuestion:target,referenceIds:[]};
  if (returnTo.test(q)) return returned ? {previousQuestion:returned,referenceIds:[]} : empty;
  // The service prepends the public recording ID on an explicit replay.
  if (input.journal.replay) return {referenceIds:input.journal.references.slice(0,1)};
  if (previous && identifyAssistant(previous.text)) return empty;
  const words = keywords(q);
  const related = previous && [...keywords(previous.q)].some(w=>words.has(w));
  const brief = q.trim().split(/\s+/).length<=5;
  if (!related && !revision.test(q) && !followUp.test(q) &&
      !(brief && /^(?:how|who|when|what did you|comment|qui|quand|quel)/.test(q))) return empty;
  return {previousQuestion:previous?.text, referenceIds:input.journal.references.slice(0,8)};
}

// The derived view consists of visitor turn pointers. Never import assistant
// wording, inferred summary text, or untrusted source IDs into scenario facts.
export function conversationState(input:LlmGenerationInput) {
  const {turns,active} = thread(input);
  let language: "en"|"fr" = "en";
  let register: "formal"|"informal"|undefined;
  for (const {text,q} of turns) {
    language = languageOf(text,language);
    if (/\b(?:vouvoy\w*|vouvoiement|formal french)\b/.test(q)) register="formal";
    else if (/\b(?:tutoy\w*|tutoie\w*|informal french)\b/.test(q)) register="informal";
    else if (language==="fr" && /\b(?:vous|vos|votre)\b/.test(q)) register="formal";
    else if (language==="fr" && /\b(?:tu|tes|ton|ta|toi)\b/.test(q)) register="informal";
  }
  const corrections:number[] = [], challenges:number[] = [], constraints:number[] = [];
  const quantities:{turn:number,value:string,object:string,supersededBy?:number}[] = [];
  const gaps = new Set(input.journal.earlier.filter(e=>e.unanswered).map(e=>e.turn));
  const unresolved:number[] = [];
  let objective = active[0].turn;
  for (const {turn,q,text} of active) {
    if (gaps.has(turn)) unresolved.push(turn);
    if (complaint.test(q)) challenges.push(turn);
    if (revision.test(q)) corrections.push(turn);
    if (/\b(?:our goal|objective|i want to|we want to|we need to|help me|objectif|je veux|nous voulons|aidez moi|aide moi)\b/.test(q)) objective=turn;
    const values = text.matchAll(/\b(\d+(?:[.,]\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|deux|trois|quatre|cinq|sept|huit|neuf|dix)\s+([\p{L}-]{2,})/giu);
    for (const [,value,object] of values) {
      if (/^(?:sentences?|phrases?|words?|mots?|bullets?|puces?)$/i.test(object)) continue;
      if (revision.test(q) && !comparison.test(q)) {
        for (const prior of quantities) {
          if (prior.turn!==turn && !prior.supersededBy && fold(prior.object)===fold(object)) prior.supersededBy=turn;
        }
      }
      quantities.push({turn,value,object});
      if (quantities.length>12) quantities.shift();
    }
    if (quantities.at(-1)?.turn===turn || revision.test(q) ||
        /\d|\b(?:must|only|without|cannot|no|assume|suppose|exclude|need|sans|seulement|uniquement|doit|faut|aucun|pas|supposons|exclure)\b/.test(q)) constraints.push(turn);
  }
  return {
    request:input.turn, objective, language, register: language==="fr" ? register : undefined,
    constraints:constraints.slice(-8), quantities, corrections:corrections.slice(-5),
    challenges:challenges.slice(-3), unresolved:unresolved.slice(-4),
    referents:active.slice(-4,-1).map(row=>row.turn)
  };
}

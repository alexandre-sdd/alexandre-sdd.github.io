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
export function correctionTarget(input:LlmGenerationInput){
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

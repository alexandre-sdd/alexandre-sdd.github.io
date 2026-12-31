import { career as readPublished, ownerFacts } from "@portfolio/interview-core";
import { month } from "./answers.js";

// The master's is published as completed, so any ordinary way of saying so is
// true. The requirements of the engineering degree are met and its diploma is
// being issued, so it is never said to be awarded or held.
const quote=(s:string)=>s.replace(/[‘’]/g,"'");
export const invented=/\b(?:ph\.?d|doctorat\w*|mba|hono[u]?rs?|cum laude|(?:with|avec) distinction|valedictorian|gpa|(?:avec|with) (?:une |la )?mention|major de promo\w*|top of (?:my|the) (?:class|year|cohort|promotion))\b/i;
const masters="(?:Columbia )?(?:M\\.?S\\.?c?|MSc|[Mm]aster(?:'?s)?(?: degree| of [Ss]cience)?(?: \\(MS\\))?|(?:[Dd]egree|[Dd]iplôme)(?= (?:in Business|en Business|from Columbia|at Columbia|de Columbia|de l'universit)))(?![\\p{L}'])";
const held=new RegExp("(?<!\\p{L})(?:(?:have|hold|earned|completed|received|obtained|got|finished|graduated with)(?: also| just| recently)?(?: (?:earned|completed|received|obtained|finished))? (?:a|an|my|the) (?:recent )?)"+masters,"gu");
const heldFr=new RegExp("(?<!\\p{L})(?:(?:[Jj]'ai|[Jj]e détiens|[Jj]e possède|[Jj]e suis titulaire d'|[Jj]e suis diplômée? d')(?: aussi| également)?(?: (?:obtenu|terminé|validé|décroché|fini|eu))? ?(?:un|mon|le) )"+masters,"gu");
const alum=/(?<!\p{L})(?:(?:I|I've|I have)(?: just| recently)? graduated from|I'm a(?: recent)? graduate of|[Jj]e suis (?:tout juste |récemment )?diplômée? de(?: l'université)?) (?:the )?(?=Columbia)/gu;
const clause=(s:string)=>s.split(/[.;!?]|, (?:and|et|then|puis|after|après|with|avec)\b| (?:and|et) (?=(?:an?|my|the|un|une|mon|le|la|I|je|j'|did|studied|worked|built|now)\b)/)[0];
/** Nothing in this clause goes beyond the published master's. */
function published(rest:string) {
  const s=clause(rest);
  return !invented.test(s)&&!/(?:^| )(?:in|en) (?!Business Analytics|business analytics|[Dd]ecember|décembre|2026|New York)\p{L}/u.test(s)&&
    !/ (?:from|at|de|à) (?!Columbia|l'[Uu]niversité (?:de )?Columbia|the Columbia|New York)\p{L}/u.test(s)&&
    [...s.matchAll(/\b(?:19|20)\d\d\b/g)].every(y=>y[0]==="2026")&&!/\b(?:january|february|march|april|may|june|july|august|september|october|november|janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre) 20/i.test(s);
}
const program=/(?<=(?:studied|studying|trained|did|completed) (?:for |in |on )?(?:the |my )?|(?:program(?:me)?|track|cursus) (?:for the |of the |du |de |d')?)(?:[Dd]iplôme d'[Ii]ngénieur|[Ee]ngineering (?:degree|diploma)(?= (?:program|track)))(?: \(MEng\))?/gu;

const course="(?:[Ee]ngineering (?:degree|diploma)|[Dd]egree in engineering|MEng|[Dd]iplôme d'[Ii]ngénieur|cursus d'ingénieur|études d'ingénieur)(?: \\((?:[Dd]iplôme d'[Ii]ngénieur|MEng)\\))?";
const met=[new RegExp("(?:completed|finished|fulfilled|met|validated|passed)(?: all)?(?: of)?(?: the| my)?(?: academic| course| remaining)? requirements (?:for|of) (?:the |my |an )?"+course,"gu"),
  new RegExp("(?:completed|finished|fulfilled|met|validated)(?: all)?(?: of)?(?: the| my)? "+course+" (?:requirements|program(?:me)?|curriculum|coursework)","gu"),
  /(?:completed|finished) (?:the |my )?(?:engineering )?(?:program(?:me)?|curriculum)(?= (?:at|from) Centrale)/gu];
const metFr=new RegExp("(?:validé|rempli|terminé|fini)(?: toutes?| tous)?(?: les?| mon| mes| la)?(?: (?:conditions|exigences|crédits) (?:de |du |d')(?:mon |l'|la )?| )(?:"+course+"|(?:cursus|programme|scolarité)(?= (?:à|de) Centrale))","gu");
const waiting=/(?:,? (?:and|but|with) |, )?(?:(?:the|my) )?(?:diploma|degree)(?: itself)?(?: is| was)?(?: still)? (?:being issued|pending|on its way|to be issued|not (?:yet )?(?:issued|awarded)(?: yet)?|hasn't been (?:issued|awarded)(?: yet)?|has not (?:yet )?been (?:issued|awarded)(?: yet)?)/gu;
const waitingFr=/(?:,? (?:et|mais|avec) |, )?(?:(?:le|mon) )?(?:diplôme|titre)(?: lui-même)?(?: est| étant)?(?: encore)? (?:en cours de délivrance|en attente|en cours d'émission|à venir|pas encore (?:délivré|remis)|n'(?:est|a) pas encore (?:été )?(?:délivré|remis))/gu;

// The preparatory years have no diploma to wait for.
const prep=/prépa(?!r[ée]\b)|preparatory|Charlemagne|Saint-Louis/i;

/** The same text with true statements about the degrees put in the plain form
 * that the checks know. Only the checks read it. It is never published. */
export function plainDegrees(answer:string) {
  const s=quote(answer);
  if(!/master|diplôm|degree|graduat|\bM\.?S/i.test(s))return answer;
  const plain=s.replace(held,(m,...a)=>published(s.slice(a.at(-2)+m.length))?"finished my MS":m)
    .replace(heldFr,(m,...a)=>{const at=a.at(-2);return published(a.at(-1).slice(at+m.length))?(m[0]==="J"?"J":"j")+"'ai fait mon MS":m;})
    .replace(alum,(m,...a)=>published(a.at(-1).slice(a.at(-2)+m.length))?(/^j/i.test(m)?"j'ai fait mon MS à ":"I finished my MS at "):m)
    .replace(met[0],"studied engineering").replace(met[1],"studied engineering").replace(met[2],"studied engineering")
    .replace(metFr,"suivi des études d'ingénieur").replace(/[^.;!?]+/g,x=>prep.test(x)?x:x.replace(waiting,"").replace(waitingFr,""))
    .replace(program,"engineering");
  return plain===s?answer:plain;
}

const engineering="(?:engineering (?:degree|diploma)|degree in engineering|MEng|M\\.Eng\\.?|(?:[Mm]aster(?:'?s)?(?: degree)?|[Dd]egree|[Dd]iplôme) (?:from|at|de|à) (?:École )?Centrale\\p{L}*|(?:[Mm]aster(?:'?s)?(?: degree)?|[Dd]egree) in (?:[Mm]athematics|[Aa]pplied [Mm]athematics|[Ee]ngineering)|[Dd]iplôme d'[Ii]ngénieur)";
const awarded=[new RegExp("(?<!\\p{L})(?:I|I've)(?: also| just)?(?: have| hold| earned| received| obtained| got| was awarded| completed| finished| graduated with)[^.;!?]{0,110}?(?<!\\p{L})(?:an?|my|the) (?:French )?"+engineering,"u"),
  /(?<!\p{L})(?:I|I've|I have)(?: just| also)? graduated (?:from|at) (?:École )?Centrale|(?<!\p{L})Centrale\p{L}* (?:graduate|alum\p{L}*)|graduate of Centrale/u,
  new RegExp("(?<!\\p{L})(?:[Jj]'ai|[Jj]e détiens|[Jj]e suis titulaire)[^.;!?]{0,110}?(?<!\\p{L})(?:un|mon|le|du|d'un) "+engineering,"u"),
  /(?<!\p{L})diplômée? (?:de|d'|en)[^.;!?]{0,40}Centrale|ingénieure? diplômée?/u];
const unclaimed=/requirements|conditions|exigences|pending|being issued|on its way|en cours|en attente|(?:n't|\b(?:not|never|pas|jamais|if|si)\b)|\b(?:studied|studying|track|program(?:me)?|cursus|préparé|suivi)\b[^.;!?]{0,60}(?:[Dd]iplôme|[Ee]ngineering|MEng)/u;

/** An engineering degree said to be held, replaced by its real status. */
export function pendingDegree(answer:string,lang:"en"|"fr",sentencesOf:(s:string)=>string[]) {
  let out=answer;
  for(const sentence of sentencesOf(answer)){
    const s=quote(sentence);
    if(sentence.endsWith("?")||unclaimed.test(s)||invented.test(s)||!awarded.some(r=>r.test(s)))continue;
    const {schools}=readPublished(), ms=schools.find(x=>x.completed)!;
    const [from,to]=schools.find(x=>/^Dipl/.test(x.degree))!.dates.split(" - ").map(d=>month(d,lang));
    const fact=ownerFacts.find(f=>f.sourceId==="bio:diploma")!;
    const both=/Columbia|Business Analytics/i.test(s);
    out=out.replace(sentence,()=>(both?lang==="fr"?`J’ai un MS in Business Analytics de Columbia, terminé en ${month(ms.dates,lang)}. `:
      `I have an MS in Business Analytics from Columbia, completed in ${month(ms.dates,lang)}. `:"")+fact[lang]+(!both?"":lang==="fr"?` J’y ai suivi le cursus du Diplôme d’Ingénieur de ${from} à ${to}.`:` I studied there from ${from} to ${to}.`));
  }
  return out;
}

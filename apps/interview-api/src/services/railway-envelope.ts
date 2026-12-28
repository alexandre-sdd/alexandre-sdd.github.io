import { loadGeneratedCorpus, loadPortfolioContent } from "@portfolio/interview-core";
import type { LlmGenerationInput } from "./interview-service.js";

const {targetRoleLine, location, recruiterQuickFacts, education} = loadPortfolioContent();

// Compatibility only. The deployed service retrieves again under its own
// policy. These notes are untrusted hints, never a new evidence authority.
export function railwayEnvelope(input: LlmGenerationInput) {
  const { question, history, journal, role, asOf, evidence } = input;
  const guide = "Follow the visitor’s language, audience and latest brief over any preset. Keep alternatives, owners and exclusions distinct. Check prior answers, dates, status and attribution against published records. Say when uncertain.";
  const earlier = journal.earlier;
  const retained = new Set<number>();
  const quotes = () => earlier.filter(e => retained.has(e.turn)).map(e => [e.turn, e.text]);
  const notes: {guide:string,asOf:string, earlierVisitor:unknown[], omitted:number, replay?:string, hints:string[]} = {
    asOf, guide, earlierVisitor:[], omitted:journal.omitted + earlier.length, replay:journal.replay, hints:[]
  };
  // Preserve the opening and most recent updates as whole numbered statements.
  for (const item of [earlier[0], ...earlier.slice(1).reverse()]) {
    if (!item) continue;
    retained.add(item.turn);
    if (JSON.stringify({...notes, earlierVisitor:quotes()}).length > 1600) retained.delete(item.turn);
  }
  notes.earlierVisitor = quotes();
  notes.omitted -= retained.size;
  const sent: string[] = [];
  const hints: {id:string, text:string}[] = [];
  const labelsOnly: string[] = [];
  const add = (value:string, id?:string) => {
    if (JSON.stringify({...notes, hints:[...notes.hints,value]}).length > 1600) return false;
    notes.hints.push(value);
    if (id) { sent.push(id); hints.push({id, text:value}); }
    return true;
  };
  const corpus = loadGeneratedCorpus();
  const prior = journal.references.map(id => corpus.chunks.find(c => c.id === id)?.title).filter(Boolean);
  if (prior.length) add("Earlier references only: " + [...new Set(prior)].slice(0,3).join(", "));
  // Mirror the same always-available profile as the direct path, without
  // displacing verbatim statements or tagging an inferred role.
  const profile = corpus.chunks.find(c => c.id === "overview:profile");
  if (profile) add([location, targetRoleLine, recruiterQuickFacts?.searchGeography].filter(Boolean).join(" · "), profile.id);
  for (const [i, record] of education.entries()) {
    if (JSON.stringify(notes).length > 700) break;
    add([record.school, record.dates].join(" · "), "education:" + i);
  }
  const selected = new Set<string>();
  const carry = evidence.filter(m => m.reasons.includes("context source"));
  for (const {chunk} of [...evidence.slice(0,1), ...carry, ...evidence.slice(1)]) {
    if (selected.size >= 4 || selected.has(chunk.sourceId) || sent.includes(chunk.id)) continue;
    const label = [chunk.title, chunk.section, chunk.academic ? "academic" : ""].filter(Boolean).join(" · ");
    const sentences = chunk.text.split(/(?<=[.!?])\s+(?=[A-Z0-9])/);
    let excerpt = "";
    for (const sentence of sentences) {
      if ((excerpt + sentence).length > 340) break;
      excerpt += " " + sentence;
    }
    if (excerpt && add(label + "." + excerpt, chunk.id)) selected.add(chunk.sourceId);
    else if (add(label,chunk.id)) {
      selected.add(chunk.sourceId);
      labelsOnly.push(chunk.id);
    }
  }
  return {
    body:{
      question,
      history, conversationSummary:JSON.stringify(notes),
      ...(role.id !== "auto" ? {roleId:role.id} : {}), topK:10
    },
    sent, labelsOnly, hints, earlierTurns:[...retained].sort((a,b) => a-b), omitted:notes.omitted
  };
}

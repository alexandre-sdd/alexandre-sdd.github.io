import { passage, similarities } from "./embeddings.js";
import type { GeneratedCorpus, RetrievalMatch, RetrievalOptions } from "./types.js";

function tokens(text: string): string[] {
  return (text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter(word => word.length > 1);
}

function buildLexicalIndex(corpus: GeneratedCorpus) {
  const frequencies = new Map<string, number>();
  const docs = corpus.chunks.map(chunk => {
    const words = tokens(passage(chunk));
    const counts = new Map<string, number>();
    for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
    for (const word of counts.keys()) frequencies.set(word, (frequencies.get(word) ?? 0) + 1);
    return { counts, length: words.length };
  });
  const average = docs.reduce((sum, doc) => sum + doc.length, 0) / docs.length || 1;

  // BM25 with k1 = 1.2 and b = .75. Repeating a query term cannot amplify it.
  return (query: string) => {
    const scores = docs.map(() => 0);
    for (const word of new Set(tokens(query))) {
      const df = frequencies.get(word);
      if (!df) continue;
      const idf = Math.log((docs.length + 1) / (df + 0.5));
      docs.forEach(({ counts, length }, i) => {
        const tf = counts.get(word) ?? 0;
        scores[i] += idf * tf * 2.2 / (tf + 1.2 * (0.25 + 0.75 * length / average));
      });
    }
    return scores;
  };
}

const lexicalIndexes = new WeakMap<GeneratedCorpus, ReturnType<typeof buildLexicalIndex>>();
type Mode = "bm25" | "e5-small-q8+bm25";
let mode: Mode = "bm25";
const modes = new WeakMap<RetrievalMatch[], Mode>();
let warned = false;

/** Pass the returned list for request-scoped telemetry across concurrent lookups. */
export function retrievalMode(results?: RetrievalMatch[]) {
  return results ? modes.get(results) ?? "none" : mode;
}

export async function retrieveEvidence(
  corpus: GeneratedCorpus,
  question: string,
  options: RetrievalOptions = {}
): Promise<RetrievalMatch[]> {
  const { topK = 8, maxPerSource = 2 } = options;
  if (!question.trim() || topK <= 0 || !corpus.chunks.length) return [];
  let lexical = lexicalIndexes.get(corpus);
  if (!lexical) {
    lexical = buildLexicalIndex(corpus);
    lexicalIndexes.set(corpus, lexical);
  }

  // Keep the current question independent. A second, lower-weight search can
  // resolve implicit follow-ups from the previous visitor turn and known titles.
  const current = question.trim().slice(0, 2000);
  const queries = [current];
  const references = new Map<string, string>();
  for (const id of options.referenceIds ?? []) {
    const record = corpus.chunks.find(c => c.id === id);
    if (record && !references.has(record.sourceId)) references.set(record.sourceId, record.title);
    if (references.size === 2) break;
  }
  const context = [...references.values(), options.previousQuestion?.slice(-450)].filter(Boolean).join(". ");
  if (context) queries.push(current + ". " + context);

  let dense: number[][] | undefined;
  if (process.env.INTERVIEW_EMBEDDINGS !== "off") {
    try {
      dense = await similarities(corpus, queries);
    } catch {
      if (!warned) console.warn("Local E5 unavailable. Using BM25. Check npm run setup:embeddings.");
      warned = true;
    }
  }
  mode = dense ? "e5-small-q8+bm25" : "bm25";

  // Weighted reciprocal rank fusion avoids comparing raw cosine and BM25
  // scores. Limit each list to avoid crediting the entire corpus for every query.
  const matches: RetrievalMatch[] = corpus.chunks.map(chunk => ({ chunk, score: 0, reasons: [] }));
  const contextScores = new Map<RetrievalMatch, number>();
  const fuse = (scores: number[], weight: number, label: string, contextual: boolean) => {
    scores.map((score, i) => ({ score, i }))
      .filter(row => row.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, Math.max(20, topK))
      .forEach(({ i }, rank) => {
        const contribution = weight / (10 + rank + 1);
        matches[i].score += contribution;
        if (contextual) contextScores.set(matches[i], (contextScores.get(matches[i]) ?? 0) + contribution);
        matches[i].reasons.push(`${label} #${rank + 1}`);
      });
  };
  const literal = lexical(current);
  queries.forEach((query, i) => {
    const weight = i === 0 ? 1 : 0.35;
    const prefix = i === 0 ? "" : "context ";
    fuse(i ? lexical(query) : literal, weight, prefix + "BM25", i > 0);
    if (dense) fuse(dense[i], 2 * weight, prefix + "E5", i > 0);
  });

  // Rerank within each referenced source as well. A referent can be
  // outside every global shortlist, especially for open-ended follow-ups.
  const carry: RetrievalMatch[] = [];
  for (const source of references.keys()) {
    const group = matches.map((match, i) => ({match,i, relevance:0})).filter(m => m.match.chunk.sourceId === source);
    const rank = (scores: number[], weight: number) => {
      group.sort((a,b) => scores[b.i] - scores[a.i]).forEach((row,i) => {
        if (scores[row.i] > 0) row.relevance += weight / (i + 1);
      });
    };
    rank(literal,1);
    if (dense) rank(dense[0],2);
    carry.push(group.sort((a,b) => b.relevance - a.relevance)[0].match);
  }
  const selected: RetrievalMatch[] = [];
  const counts = new Map<string, number>();
  for (const match of matches.sort((a, b) => b.score - a.score)) {
    const id = match.chunk.sourceId;
    const count = counts.get(id) ?? 0;
    if (match.score <= 0 || count >= maxPerSource) continue;
    selected.push(match);
    counts.set(id, count + 1);
    if (selected.length >= topK) break;
  }
  // Protect the independent lead result on topic changes. At most two
  // tail slots may be replaced, without duplicating an existing source.
  const contextBest = [...contextScores].sort((a,b) => b[1] - a[1])[0]?.[0];
  if (!carry.length && contextBest) carry.push(contextBest);
  for (const match of carry.slice(0, Math.max(0,topK - 1))) {
    if (selected.some(m => m.chunk.sourceId === match.chunk.sourceId)) continue;
    if (selected.length >= topK) {
      let index = selected.length - 1;
      while (index > 0 && references.has(selected[index].chunk.sourceId)) index--;
      if (index <= 0) continue;
      selected.splice(index,1);
    }
    match.reasons.push("context source");
    selected.push(match);
  }
  modes.set(selected, mode);
  return selected;
}

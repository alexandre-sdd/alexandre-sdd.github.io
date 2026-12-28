import { readFileSync } from "node:fs";
import { loadPortfolioContent, buildCorpusFromContent } from "./corpus.js";
import { retrievalMode, retrieveEvidence } from "./retrieval.js";

const fixtures: [string, string, string][] = JSON.parse(readFileSync(
  new URL("../../../scripts/retrieval-fixtures.json", import.meta.url), "utf8"
));
const corpus = buildCorpusFromContent(loadPortfolioContent());
const results: { language: string; rank: number; mode: string; ms: number }[] = [];
for (const [label, en, fr] of fixtures) {
  for (const [language, question] of Object.entries({ en, fr })) {
    const start = performance.now();
    const matches = await retrieveEvidence(corpus, question, { topK: 12 });
    const ms = performance.now() - start;
    const rank = matches.findIndex(({ chunk }) =>
      label.split("|").some(id => chunk.id === id || chunk.id.startsWith(id + ":"))
    ) + 1;
    results.push({ language, rank, mode: retrievalMode(), ms });
  }
}
function summarize(rows: typeof results) {
  const hits = (k: number) => rows.filter(({ rank }) => rank > 0 && rank <= k).length;
  return { queries: rows.length, hit1: hits(1), hit3: hits(3), hit6: hits(6), hit8: hits(8),
    mrr12: rows.reduce((sum, r) => sum + (r.rank ? 1 / r.rank : 0), 0) / rows.length };
}
const times = results.slice(1).map(r => r.ms).sort((a, b) => a - b);
const quantile = (p: number) => times[Math.ceil(times.length * p) - 1];
console.log(JSON.stringify({
  corpus: corpus.generatedAt, modes: [...new Set(results.map(r => r.mode))], chunks: corpus.chunkCount,
  all: summarize(results), en: summarize(results.filter(r => r.language === "en")),
  fr: summarize(results.filter(r => r.language === "fr")),
  coldMs: results[0].ms, warmP50Ms: quantile(.5), warmP95Ms: quantile(.95), rssBytes: process.memoryUsage().rss
}, null, 2));

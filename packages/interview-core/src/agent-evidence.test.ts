import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { agentFacts } from "../../../interview/agent-evidence.js";
import { buildCorpusFromContent, loadPortfolioContent } from "./corpus.js";
import { retrieveEvidence } from "./retrieval.js";

const content = loadPortfolioContent();
const corpus = buildCorpusFromContent(content);
const scores = JSON.parse(readFileSync(new URL("../../../assets/condorchito/scores.json", import.meta.url), "utf8"));
const find = (query: string) => retrieveEvidence(corpus, query, { topK: 3, roleId: "ai-engineer" });

test("publish the profile start month independently of calendar availability", () => {
  for (const q of ["When can you start?", "Quand es-tu disponible ?", "What is your full-time start date?"]) {
    const best = find(q)[0].chunk;
    assert.equal(best.id, "overview:availability");
    assert.ok(best.text.includes(content.availability));
  }
  assert.ok(!find("Check my calendar availability for a meeting").some(m => m.chunk.id === "overview:availability"));
});

test("shared agent facts match indexed evidence, with separate specialist and generic results", () => {
  const agent = corpus.chunks.filter(c => c.projectId === "condorchito");
  assert.ok(agent.every(c => c.publicUrl === "/condorchito.html"));
  assert.equal(agent.map(c => c.text).join(" "), agentFacts(scores).join(" "));
  assert.match(agentFacts(scores).join(" "), /specialist passed 6\/6/);
  const hits = find("What were the Condorchito 4B and 35B benchmark scores?");
  assert.match(hits[0].chunk.text, /single-action scores.*4B passed 0\/5.*35B passed 3\/5/);
  assert.match(find("Why did Condorchito miss the time?")[0].chunk.text, /10:00 instead of 10:30/);
  assert.ok(find("How did you build your browser agent?")[0].chunk.projectId === "condorchito");
});

test("derive pass counts from the matrix and omit them if incomplete or duplicated", () => {
  const changed = structuredClone(scores);
  const first = changed.find((s: {model:string, version:string, arm:string}) =>
    s.model === "4b" && s.version === "single" && s.arm === "pixels");
  first.pass = true;
  assert.match(agentFacts(changed).join(" "), /single-action scores. 4B passed 1\/5/);
  for (const invalid of [undefined, scores.slice(1), [...scores.slice(1), scores[1]]]) {
    assert.doesNotMatch(agentFacts(invalid).join(" "), /single-action scores/);
  }
});

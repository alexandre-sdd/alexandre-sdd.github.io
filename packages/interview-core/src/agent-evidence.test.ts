import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { agentFacts } from "../../../interview/agent-evidence.js";
import { buildCorpusFromContent, loadPortfolioContent } from "./corpus.js";
import { retrieveEvidence } from "./retrieval.js";

const content = loadPortfolioContent();
const corpus = buildCorpusFromContent(content);
const scores = JSON.parse(readFileSync(new URL("../../../assets/condorchito/scores.json", import.meta.url), "utf8"));
const find = (query: string) => retrieveEvidence(corpus, query, { topK: 5 });

test("publish the profile start month independently of calendar availability", async () => {
  const availability = corpus.chunks.find(c => c.id === "overview:availability");
  assert.ok(availability && availability.text.includes(content.availability));
  assert.doesNotMatch(availability.text, /calendar|meeting|appointment/i);
  assert.ok((await find("What is your full-time start date?")).some(m => m.chunk === availability));
});

test("shared agent facts match indexed evidence, with separate specialist and generic results", async () => {
  const agent = corpus.chunks.filter(c => c.projectId === "condorchito");
  assert.ok(agent.every(c => c.publicUrl === "/condorchito.html"));
  assert.equal(agent.map(c => c.text).join(" "), agentFacts(scores).join(" "));
  assert.match(agentFacts(scores).join(" "), /specialist passed 6\/6/);
  const hits = await find("What were the Condorchito 4B and 35B benchmark scores?");
  assert.ok(hits.some(m => /single-action scores.*4B passed 0\/5.*35B passed 3\/5/.test(m.chunk.text)));
  assert.ok((await find("Condorchito missed time")).some(m => /10:00 instead of 10:30/.test(m.chunk.text)));
  assert.ok((await find("How did you build your browser agent?")).some(m => m.chunk.projectId === "condorchito"));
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

import test from "node:test";
import assert from "node:assert/strict";
import { buildCorpusFromContent, loadPortfolioContent } from "./corpus.js";
import { ownerFacts, portfolioFacts } from "./knowledge.js";
import { requireReview } from "./review.js";
import { retrieveEvidence } from "./retrieval.js";

const content = loadPortfolioContent();
const corpus = buildCorpusFromContent(content);
const facts = [...ownerFacts, ...portfolioFacts];

test("approved bilingual narratives have a single provenance and unit per measurement", () => {
  assert.equal(new Set(facts.map(f => f.sourceId)).size, facts.length);
  assert.equal(new Set(corpus.chunks.map(c => c.id)).size, corpus.chunkCount);
  for (const fact of facts) {
    assert.ok(fact.public && fact.assignmentId && fact.provenance && fact.actor && fact.status);
    assert.ok(fact.en && fact.fr && fact.en !== fact.fr);
    const documents = corpus.chunks.filter(c => c.id === fact.sourceId);
    if (fact.origin === "owner") {
      assert.equal(documents.length, 0);
      assert.match(fact.date!, /record, 2026-/);
    } else {
      assert.equal(documents.length, 1);
      assert.equal(documents[0].assignmentId, fact.assignmentId);
      assert.deepEqual(documents[0].facts, [fact]);
      assert.ok(documents[0].publicUrl);
    }
    const numbers = (s:string) => s.replace(/(\d),(\d)/g,"$1.$2").match(/\d+(?:\.\d+)?/g) ?? [];
    for (const m of fact.measurements) {
      assert.ok(m.unit && m.kind);
      for (const n of numbers(m.value)) {
        for (const s of [fact.en, fact.fr]) {
          const values = numbers(s.replace(/\btwo\b|\bdeux\b/gi, "2").replace(/\bthree\b|\btrois\b/gi, "3")
            .replace(/\bquinzaine\b/g, "15"));
          assert.ok(values.some(x => x === n), fact.id + " " + n);
        }
      }
    }
  }
});

test("changing either translation, origin, actor, date or quantity invalidates a reviewed pair", () => {
  const fact = portfolioFacts.find(f => f.assignmentId === "sales-forecast")!;
  for (const edited of [
    {...fact, en: fact.en.replace("300", "600")}, {...fact, fr: fact.fr.replace("300", "600")},
    {...fact, date: "Jan 2005"}, {...fact, measurements: []}, {...fact, actor: "team" as const},
    {...fact, origin: "owner" as const}
  ]) assert.throws(() => requireReview([edited], content), /Review both/);
  const revised = structuredClone(content);
  revised.experience[4].highlights[2] = "A revised account awaiting review.";
  assert.throws(() => buildCorpusFromContent(revised), /Review both/);
  assert.throws(() => requireReview([{...ownerFacts[0], status:"certified"}], content), /Review both/);
});

test("CRAFToDEX deployment stays shared, its later rollout does not become a portfolio claim or specify disputed regions", () => {
  const original = portfolioFacts.find(f => f.assignmentId === "craft")!;
  const update = ownerFacts.find(f => f.id === "bio:craft-rollout")!;
  assert.equal(original.status, "deployed");
  assert.match(original.en + ownerFacts.find(f => f.id === "bio:craft-build")!.en, /helped deploy.+helped deploy/is);
  assert.equal(update.status, "deployed");
  assert.equal(update.assignmentId, original.assignmentId);
  assert.equal(update.actor, "team");
  assert.match(update.en, /we rolled out.+multiple regions/i);
  assert.match(update.fr, /nous avons déployé.+plusieurs régions/i);
  assert.match(update.en, /at the time.+monthly/i);
  assert.match(update.fr, /au moment.+chaque mois/i);
  assert.doesNotMatch(update.fr + update.en, /hong kong|benelux|china|chine|germany|allemagne/i);
  for (const chunk of corpus.chunks.filter(c => c.assignmentId === "craft"))
    assert.doesNotMatch(chunk.text, /rolled out|used monthly|monthly sales|300\+/i);
});

test("dated assignments share the original page without transferring evidence", () => {
  const accounting = corpus.chunks.find(c => c.id === "experience:4")!;
  const sales = corpus.chunks.find(c => c.id === "experience:sales-forecast")!;
  assert.equal(accounting.publicUrl, sales.publicUrl);
  assert.equal(accounting.sourceId, sales.sourceId);
  assert.notEqual(accounting.assignmentId, sales.assignmentId);
  assert.notEqual(accounting.citationLabel, sales.citationLabel);
  assert.match(accounting.text, /30M\+/);
  assert.match(sales.text, /300\+/);
  for (const chunk of corpus.chunks.filter(c => c.assignmentId === sales.assignmentId))
    assert.doesNotMatch(chunk.text, /finance review|CRAFToDEX|accounting|anomal|30M\+/i);
  for (const chunk of corpus.chunks.filter(c => c.assignmentId === "hospital-flow"))
    assert.doesNotMatch(chunk.text, /80 physicians|scheduling MVP|respiratory/i);
  assert.match(portfolioFacts.find(f => f.sourceId === "education:0")!.fr, /terminé.+décembre 2026/);
  assert.match(portfolioFacts.find(f => f.status === "simulation")!.fr, /restait à faire/);
});

test("search distinguishes assignments and related work across employers in both languages", async () => {
  for (const [q, id] of [
    ["Could you forecast sales when each item had very little history?", "sales-forecast"],
    ["Prévoir les ventes mensuelles avec peu de données", "sales-forecast"],
    ["Which ledger anomalies would you explain to an accountant?", "craft"],
    ["Relier les alertes comptables au travail des équipes financières", "craft"],
    ["Comment prévoir l’affluence aux urgences ?", "hospital-flow"],
    ["How would you assign physicians to shifts?", "hospital-scheduling"],
    ["Simulating missed appointments in an outpatient practice", "outpatient-simulation"]
  ]) {
    const matches = await retrieveEvidence(corpus, q, {topK: 5});
    assert.ok(matches.some(m => m.chunk.assignmentId === id), id);
  }
});

test("a public owner reference preserves assignment continuity without indexing it as a document", async () => {
  const references = ["bio:craft-rollout", "experience:sales-forecast"];
  const matches = await retrieveEvidence(corpus, "Et quelles en étaient les limites ?", { referenceIds: references });
  for (const id of ["craft", "sales-forecast"]) assert.ok(matches.some(m => m.chunk.assignmentId === id));
  assert.ok(matches.every(m => !m.chunk.id.startsWith("bio:")));
});

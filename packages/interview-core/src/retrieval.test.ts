import test from "node:test";
import assert from "node:assert/strict";

import { loadPortfolioContent } from "./corpus.js";
import { DEFAULT_ROLE_ID, ROLE_PRESETS } from "./presets.js";
import { buildCorpusFromContent } from "./corpus.js";
import { retrievalMode, retrieveEvidence } from "./retrieval.js";

test("buildCorpusFromContent creates a non-trivial chunk set", () => {
  const content = loadPortfolioContent();
  const corpus = buildCorpusFromContent(content);

  assert.ok(corpus.chunkCount >= 20);
  assert.equal(corpus.chunkCount, corpus.chunks.length);
});

test("corpus includes every local portfolio source type used by the interviewer", () => {
  const content = loadPortfolioContent();
  const corpus = buildCorpusFromContent(content);

  content.projects.forEach((project) => {
    assert.ok(
      corpus.chunks.some((chunk) => chunk.sourceType === "project" && chunk.projectId === project.id),
      `Missing project corpus chunks for ${project.id}`
    );
  });

  content.caseStudies.forEach((caseStudy) => {
    assert.ok(
      corpus.chunks.some((chunk) => chunk.sourceType === "case-study" && chunk.projectId === caseStudy.id),
      `Missing case-study corpus chunks for ${caseStudy.id}`
    );
  });

  content.experience.forEach((experience) => {
    assert.ok(
      corpus.chunks.some(
        (chunk) =>
          chunk.sourceType === "experience" &&
          chunk.sourceId === `${experience.company}:${experience.role}`
      ),
      `Missing experience corpus chunks for ${experience.company}`
    );
  });
});

test("every work item has a learning profile with decisions or lessons", () => {
  const content = loadPortfolioContent();
  const workItems = [...content.projects, ...content.caseStudies, ...content.experience];

  workItems.forEach((item) => {
    assert.ok(item.learning, `Missing learning profile for ${"title" in item ? item.title : item.company}`);
    assert.ok(
      item.learning.decisions.length > 0 || item.learning.lessons.length > 0,
      `Learning profile needs at least one decision or lesson for ${"title" in item ? item.title : item.company}`
    );
    assert.ok(item.learning.role.length > 0);
    assert.ok(item.learning.evidenceNotes.length > 0);
  });
});

test("every project has source-backed repository knowledge", () => {
  const content = loadPortfolioContent();

  content.projects.forEach((project) => {
    assert.ok(project.sourceKnowledge?.length, `Missing source knowledge for ${project.id}`);
    project.sourceKnowledge.forEach((note) => {
      assert.ok(note.source.length > 0);
      assert.ok(note.url.length > 0);
      assert.ok(note.facts.length >= 3, `Expected at least three source facts for ${project.id}`);
    });
  });
});

test("corpus includes learning-specific chunks for every work item", () => {
  const content = loadPortfolioContent();
  const corpus = buildCorpusFromContent(content);

  content.projects.forEach((project) => {
    assert.ok(
      corpus.chunks.some((chunk) => chunk.id === `project:${project.id}:learning-lessons`),
      `Missing learning chunk for ${project.id}`
    );
  });

  content.caseStudies.forEach((caseStudy) => {
    assert.ok(
      corpus.chunks.some((chunk) => chunk.id === `case-study:${caseStudy.id}:learning-decisions`),
      `Missing case-study learning chunk for ${caseStudy.id}`
    );
  });

  content.experience.forEach((experience, index) => {
    assert.ok(
      corpus.chunks.some((chunk) => chunk.id === `experience:${index}:learning-role`),
      `Missing experience learning chunk for ${experience.company}`
    );
  });
});

test("corpus includes repository knowledge chunks for every project", () => {
  const content = loadPortfolioContent();
  const corpus = buildCorpusFromContent(content);

  content.projects.forEach((project) => {
    assert.ok(
      corpus.chunks.some((chunk) => chunk.id === `project:${project.id}:source-knowledge`),
      `Missing source knowledge chunk for ${project.id}`
    );
  });
});

const content = loadPortfolioContent();
const corpus = buildCorpusFromContent(content);

test("the neutral default and role labels do not prescribe evidence", () => {
  assert.equal(DEFAULT_ROLE_ID, "auto");
  for (const role of ROLE_PRESETS) assert.deepEqual(Object.keys(role).sort(), ["id", "label", "summary"]);
  for (const chunk of corpus.chunks) assert.ok(!("roleTags" in chunk));
});

test("profile, expected dates and academic designations survive indexing", () => {
  const profile = corpus.chunks.find(c => c.id === "overview:profile")!;
  assert.ok(profile.text.includes(content.location));
  assert.ok(profile.text.includes(content.recruiterQuickFacts!.searchGeography!));
  assert.ok(profile.text.includes(content.targetRoleLine));
  content.education.forEach((school, i) => assert.ok(
    corpus.chunks.find(c => c.id === "education:" + i)!.text.includes(school.dates)
  ));
  for (const item of content.projects.filter(p => p.academic)) {
    assert.ok(corpus.chunks.filter(c => c.projectId === item.id).every(c => c.academic));
  }
});

test("each project and case-study title retrieves its own evidence", async () => {
  for (const item of [...content.projects, ...content.caseStudies]) {
    const matches = await retrieveEvidence(corpus, item.title, { topK: 4 });
    assert.ok(matches.some(match => match.chunk.projectId === item.id), item.id);
  }
});

test("retrieval limits duplicate sources, preserves original chunk provenance and records ranks", async () => {
  const matches = await retrieveEvidence(corpus, "scheduling and planning", { topK: 5, maxPerSource: 1 });
  assert.equal(matches.length, 5);
  assert.equal(new Set(matches.map(m => m.chunk.sourceId)).size, matches.length);
  for (const match of matches) {
    assert.ok(corpus.chunks.includes(match.chunk));
    assert.match(match.reasons[0], /^(BM25|E5) #\d+$/);
    assert.ok(match.score > 0);
  }
});

test("blank queries, empty corpora and zero limits do not return arbitrary facts", async () => {
  assert.deepEqual(await retrieveEvidence(corpus, " "), []);
  assert.deepEqual(await retrieveEvidence({ ...corpus, chunks: [], chunkCount: 0 }, "hello"), []);
  assert.deepEqual(await retrieveEvidence(corpus, "Hello", { topK: 0 }), []);
});

test("an unknown source hint cannot contribute keywords", async () => {
  const direct = await retrieveEvidence(corpus, "scheduling");
  const invalid = await retrieveEvidence(corpus, "scheduling", { referenceIds: ["project:invented:summary"] });
  assert.deepEqual(direct, invalid);
});

test("a short contextual query retains a candidate without overriding topic changes", async () => {
  const memory = {
    previousQuestion: "Tell me about HelpfulLens review helpfulness.",
    referenceIds: ["project:helpfullens:summary"]
  };
  const followup = await retrieveEvidence(corpus, "And the limits?", memory);
  assert.ok(followup.some(m => m.chunk.projectId === "helpfullens" && m.reasons.some(r => r.startsWith("context "))));
  const changed = await retrieveEvidence(corpus, "What about NBA travel constraints?", memory);
  assert.equal(changed[0].chunk.projectId, "nba-scheduling");
});

test("lexical fallback is visible and supports unseen source names", async () => {
  const earlier = await retrieveEvidence(corpus, "scheduling");
  const previousMode = retrievalMode();
  const original = process.env.INTERVIEW_EMBEDDINGS;
  try {
    process.env.INTERVIEW_EMBEDDINGS = "off";
    const copy = structuredClone(corpus);
    copy.chunks[0].title = "Nébuleuse";
    assert.equal((await retrieveEvidence(copy, "nebuleuse"))[0].chunk, copy.chunks[0]);
    assert.equal(retrievalMode(), "bm25");
    assert.equal(retrievalMode(earlier), previousMode);
    assert.deepEqual(await retrieveEvidence(copy, "zrqqxq"), []);
  } finally {
    if (original === undefined) delete process.env.INTERVIEW_EMBEDDINGS;
    else process.env.INTERVIEW_EMBEDDINGS = original;
  }
});

test("installed E5 retrieves cross-language evidence without literal matches", async t => {
  const { checkAssets } = await import("./model-assets.js");
  if (process.env.INTERVIEW_EMBEDDINGS === "off" || !await checkAssets()) {
    return t.skip("No local model configured");
  }
  for (const [q, id] of [
    ["Peut-on anticiper les cours des devises ?", "emerging-market-fx-forecasting"],
    ["Where could a city add affordable nursery places?", "childcare-deserts-nyc"]
  ]) {
    const matches = await retrieveEvidence(corpus, q);
    assert.equal(retrievalMode(), "e5-small-q8+bm25");
    assert.ok(matches.some(m => m.chunk.projectId === id && m.reasons.some(r => r.startsWith("E5"))), id);
  }
});

test("source documents with different URLs remain independently attributable", () => {
  for (const project of content.projects) {
    const notes = project.sourceKnowledge ?? [];
    const documents = corpus.chunks.filter(c => c.projectId === project.id && c.section === "Repository knowledge");
    assert.equal(documents.length, notes.length);
    notes.forEach((note, index) => {
      assert.equal(documents[index].publicUrl, note.url.replace(/^\.\//, "/"));
      assert.ok(documents[index].text.includes(note.source));
    });
  }
});

test("long follow-ups preserve distinct comparison candidates without forcing the lead", async () => {
  const sources = content.projects.slice(0,2);
  const referenceIds = sources.map(item => corpus.chunks.find(c => c.projectId === item.id)!.id);
  for (const q of [
    "Looking back at the second option you discussed before, what would you have done differently under other circumstances?",
    "En reprenant les deux exemples du début, quel est le risque le plus important pour chaque solution ?"
  ]) {
    const matches = await retrieveEvidence(corpus,q,{referenceIds,topK:8});
    for (const source of sources) assert.ok(matches.some(m => m.chunk.projectId === source.id));
    assert.ok(matches.length <= 8);
  }
});

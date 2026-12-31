import test from "node:test";
import assert from "node:assert/strict";
import { openRequest, selectContext, speakerRequest } from "./context.js";
import { buildCorpusFromContent, loadPortfolioContent } from "./corpus.js";

const pool = buildCorpusFromContent(loadPortfolioContent()).chunks
  .filter(c => c.facts || c.id.endsWith(":summary") || c.sourceType === "overview")
  .map(chunk => ({chunk, score:0, reasons:[]}));
const choose = (question: string, referenceIds: string[] = [], previousQuestion?: string) =>
  selectContext(pool, question, {referenceIds, previousQuestion});
const ids = (q: string) => choose(q).owner.map(f => f.sourceId);

test("explicit assignments displace stale hints and include the approved stage update", () => {
  for (const q of ["Who built CRAFToDEX?", "Who built CRAFT?", "Qui a déployé le système de détection d’anomalies ?"]) {
    const result = choose(q, ["experience:sales-forecast"]);
    assert.deepEqual(result.evidence.map(m => m.chunk.id), ["experience:4"]);
    assert.ok(result.owner.some(f => f.status === "deployed" && f.actor === "team"));
    assert.ok(result.owner.every(f => f.public && f.assignmentId === "craft"));
  }
  for (const q of ["Sales forecasts?", "Et les prévisions des ventes ?"]) {
    const result = choose(q, ["bio:craft-rollout"], "CRAFToDEX?");
    assert.deepEqual(result.evidence.map(m => m.chunk.id), ["experience:sales-forecast"]);
    assert.deepEqual(result.owner, []);
  }
});

test("explicit comparisons and follow-ups keep distinct assignments", () => {
  const compared = choose("Compare les flux de patients, le planning des médecins et le volet respiratoire");
  assert.deepEqual(new Set(compared.evidence.map(m => m.chunk.assignmentId)),
    new Set(["hospital-flow","hospital-scheduling","hospital-respiratory"]));
  assert.equal(choose("And who reviewed it?", ["bio:craft-build"]).evidence[0]?.chunk.id,"experience:4");
  assert.equal(choose("Et comment ?", [], "Les changements de prix ?").evidence[0]?.chunk.id,"experience:0");
});

test("career preferences, personal interests and degree status are retrievable in both languages", () => {
  for (const q of ["What's your next step?", "Et pour votre carrière ?"]) assert.deepEqual(ids(q),["bio:career"]);
  for (const q of ["Quels sont tes loisirs ?", "Do you like jazz?"]) assert.deepEqual(ids(q),["bio:outside-work"]);
  for (const q of ["When are you graduating?", "Quand as-tu obtenu ton diplôme ?"]) {
    const fact = choose(q).evidence[0]?.chunk.facts?.[0];
    assert.equal(fact?.status,"completed");
    assert.equal(fact?.date,"Dec 2026");
  }
});

test("advice and creative prompts may abstain even with high ranks and recent references", () => {
  const ranked = pool.map(m => ({...m, score:1}));
  for (const q of ["How would you design a trial?", "Écris un poème sur la cuisine",
    "Should I change careers?", "Quel conseil pour mon entretien ?"]) {
    assert.deepEqual(selectContext(ranked,q,{referenceIds:["experience:4"],previousQuestion:"CRAFToDEX?"}),
      {evidence:[],owner:[]});
  }
});

test("career ambitions remain distinct from technical next steps, introductions and start dates", () => {
  for (const q of ["hmm what's your next step ?", "What is your next step in life?", "Et la suite pour toi ?"]) {
    assert.ok(ids(q).includes("bio:career"));
  }
  assert.deepEqual(choose("What's your next step?", [], "We need to migrate these tables").owner,[]);
  for (const q of ["What do you do?", "Parlez-moi de vous", "Why should we hire you?"]) {
    const result = choose(q);
    assert.ok(result.evidence.some(m => m.chunk.id === "overview:profile"));
    assert.ok(result.owner.some(f => f.id === "bio:career"));
  }
  assert.ok(choose("When could you start?").evidence.some(m=>m.chunk.id==="overview:availability"));
});

test("only visitor context resolves ambiguous career follow-ups", () => {
  const follow = (content:string) => selectContext(pool,"What's your next step?",{
    referenceIds:[],history:[{role:"user",content},{role:"assistant",content:"My career? I worked on CRAFToDEX."}]
  });
  assert.deepEqual(follow("How can I test a migration?").owner,[]);
  assert.equal(follow("Who are you?").owner[0]?.id,"bio:career");
  assert.ok(ids("Un souvenir de cuisine ?").includes("bio:ratatouille"));
});

test("open invitations are told apart from the visitor's own work and general questions", () => {
  for (const [q,kind] of [["What would make you a good fit?","fit"],["Pourquoi vous pour ce poste ?","fit"],
    ["What is Alexandre's professional background?","profile"],["Walk me through your resume","profile"],
    ["Tell me about a project you did","project"],["Peux-tu me parler d'un projet dont tu es fier ?","project"],["What have you built?","project"]])
    assert.equal(openRequest(q),kind,q);
  for (const q of ["Is my project a good candidate for caching?","Give me an idea for a project I could do","How do random forests work?"]) {
    assert.equal(openRequest(q),undefined,q);
    assert.ok(!speakerRequest(q),q);
  }
});

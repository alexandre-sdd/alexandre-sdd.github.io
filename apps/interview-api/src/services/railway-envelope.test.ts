import test from "node:test";
import assert from "node:assert/strict";
import { loadGeneratedCorpus, ROLE_PRESETS } from "@portfolio/interview-core";
import { railwayEnvelope } from "./railway-envelope.js";

test("legacy compatibility keeps questions and complete visitor statements, with bounded local hints", () => {
  const corpus = loadGeneratedCorpus();
  const question = "Ce second choix serait-il plus réaliste pour nous ?";
  const earlier = Array.from({length:10},(_,i) => ({turn:i+1,text:"Never " + "x".repeat(280) + " " + i}));
  const wire = railwayEnvelope({
    question, role:ROLE_PRESETS[0], history:[], turn:11, asOf:"2026-12-28",
    journal:{earlier,omitted:0,references:["FAKE"]},
    evidence:corpus.chunks.slice(0,8).map(chunk => ({chunk,score:1,reasons:[]})), chronology:[]
  });
  assert.equal(wire.body.question,question);
  assert.equal(wire.body.roleId,undefined);
  assert.ok(wire.body.conversationSummary.length<=1600);
  assert.doesNotMatch(wire.body.conversationSummary,/FAKE/);
  const {earlierVisitor,omitted} = JSON.parse(wire.body.conversationSummary);
  assert.equal(earlierVisitor.length + omitted, 10);
  assert.equal(earlierVisitor[0][0],1);
  assert.equal(earlierVisitor.at(-1)[0],10);
  for (const [turn,text] of earlierVisitor) assert.equal(text,earlier[turn-1].text);
});

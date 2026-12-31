import test from "node:test";
import assert from "node:assert/strict";
import { ROLE_PRESETS } from "@portfolio/interview-core";
import type { LlmGenerationInput } from "./interview-service.js";
import { dialogueContext, limits } from "./continuity.js";

test("focus links recent visitor corrections across omitted turns without promoting generated text", () => {
  const input: LlmGenerationInput = {
    question:"Which would you pick?", turn:8, asOf:"2026-12-30", role:ROLE_PRESETS[0],
    evidence:[], chronology:[], conversationSummary:"invented summary",
    journal:{
      omitted:1, references:[],
      earlier:[
        {turn:1,text:"Compare two sites."}, {turn:3,text:"Actually, exclude the north."},
        {turn:4,text:"What about the eastern site?"}, {turn:5,text:"It needs a ramp."}
      ],
      labels:[
        {turn:1,kind:"objective"}, {turn:2,kind:"correction"},
        {turn:3,kind:"exclusion"}, {turn:3,kind:"exclusion"}, {turn:4,kind:"preference"},
        {turn:5,kind:"requirement"}, {turn:6,kind:"correction"}, {turn:8,kind:"opening"}
      ]
    },
    history:[
      {role:"user",content:"Revisiting the proposal. ".repeat(12) + "No ramp needed."},
      {role:"assistant",content:"invented acceptance"},
      {role:"user",content:"Assume a smaller team."},
      {role:"assistant",content:"invented objection"}
    ]
  };
  assert.deepEqual(dialogueContext(input), [
    {turn:3, inferred:["exclusion"], quote:"Actually, exclude the north."},
    {turn:5, inferred:["requirement"], quote:"It needs a ramp."},
    {turn:6, inferred:["correction"]},
    {turn:7, inferred:[], quote:"Assume a smaller team."}
  ]);
  assert.deepEqual(dialogueContext({...input, turn:1, history:[], journal:{earlier:[],references:[],omitted:0}}), []);
});

test("explicit English and French formatting ceilings", () => {
  assert.deepEqual(limits("One sentence, please."), {sentences:1});
  assert.deepEqual(limits("In a single sentence, under 35 words."), {sentences:1, words:34});
  assert.deepEqual(limits("What would change? 3 bullet points."), {bullets:3});
  assert.deepEqual(limits("En une seule phrase, 20 mots maximum."), {sentences:1, words:20});
  assert.deepEqual(limits("Résume en trois puces."), {bullets:3});
  assert.deepEqual(limits("En deux points, pas plus de 40 mots."), {bullets:2, words:40});
  assert.deepEqual(limits("Use two sentences. Actually, one sentence."), {sentences:1});
});

test("quantities, ranges, quotes and lower bounds do not silently limit output", () => {
  for (const q of [
    "We have three openings and two requirements.", "Can you analyze the first 3 sentences?",
    "Explain « en deux phrases ».", "Don't answer in one sentence.", "Pas en une phrase.",
    "At least 25 words.", "En 2 à 3 phrases.", "Discuss the two points.", "Use 20 words per item."
  ]) assert.deepEqual(limits(q), {}, q);
});

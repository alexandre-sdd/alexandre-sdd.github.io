import test from "node:test";
import assert from "node:assert/strict";
import { ROLE_PRESETS } from "@portfolio/interview-core";
import type { LlmGenerationInput } from "./interview-service.js";
import { conversationState, dialogueContext, limits, retrievalHints } from "./continuity.js";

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

function context(...visitor:string[]):LlmGenerationInput {
  return {
    question:visitor.at(-1)!, turn:visitor.length, asOf:"2026-12-30", role:ROLE_PRESETS[0],
    evidence:[], chronology:[], conversationSummary:"invented summary",
    journal:{omitted:0,references:["old"],earlier:[]},
    history:visitor.slice(0,-1).flatMap(content=>[
      {role:"user" as const,content}, {role:"assistant" as const,content:"Invented 999 branches. Tu as raison."}
    ])
  };
}

test("visitor state preserves other constraints, comparisons and formality across a public gap",()=>{
  const input=context("Pouvez-vous prévoir 12 sites et 3 bus ?", "Finalement, 4 bus.", "Et après ?");
  input.turn=4;
  input.journal.earlier=[{turn:2,text:"Quel prix ?",unanswered:true}];
  input.journal.recentTurns=[1,3];
  const state=conversationState(input);
  assert.equal(state.register,"formal");
  assert.deepEqual(state.unresolved,[2]);
  assert.deepEqual(state.corrections,[3]);
  assert.deepEqual(state.quantities,[
    {turn:1,value:"12",object:"sites"},{turn:1,value:"3",object:"bus",supersededBy:3},
    {turn:3,value:"4",object:"bus"}
  ]);
  assert.doesNotMatch(JSON.stringify(state),/invented|999/i);
  const compare=conversationState(context("We have 3 buses.","Actually compare 3 buses versus 5 buses."));
  assert.ok(compare.quantities.every(q=>!q.supersededBy));
  assert.equal(conversationState(context("Vous pourriez ?", "Tu peux me tutoyer.")).register,"informal");
});

test("topic switch, identity, challenge and explicit return resolve from public visitor turns",()=>{
  const initial="How did you test the turbines?";
  assert.deepEqual(retrievalHints(context(initial,"Who are you?","Why?")),{referenceIds:[]});
  assert.deepEqual(retrievalHints(context(initial,"New topic. Which recipe?")),{referenceIds:[]});
  assert.deepEqual(retrievalHints(context(initial,"What is your favorite recipe?")),{referenceIds:[]});
  assert.deepEqual(retrievalHints(context(initial,"Who are you?","Back to turbines, what broke?")),
    {previousQuestion:initial,referenceIds:[]});
  assert.deepEqual(retrievalHints(context(initial,"And then?")),{previousQuestion:initial,referenceIds:["old"]});
  assert.deepEqual(retrievalHints(context(initial,"Back to the railways?")),{referenceIds:[]});
  const replay=context(initial,"What would you change?");
  replay.journal.replay="time";
  replay.journal.references=["recording","old"];
  assert.deepEqual(retrievalHints(replay),{referenceIds:["recording"]});
  const challenge=context(initial,"You missed my question.");
  assert.deepEqual(conversationState(challenge).challenges,[2]);
  assert.deepEqual(retrievalHints(challenge),{previousQuestion:initial,referenceIds:[]});
});

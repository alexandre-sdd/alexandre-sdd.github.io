import test from "node:test";
import assert from "node:assert/strict";
import { loadGeneratedCorpus, ownerFacts, portfolioFacts, ROLE_PRESETS } from "@portfolio/interview-core";
import { deliver, ReplyError } from "./delivery.js";
import { languageOf } from "./language.js";
import type { LlmGenerationInput } from "./interview-service.js";

const input:LlmGenerationInput={
  question:"Tell me more.",role:ROLE_PRESETS[0],history:[],turn:1,asOf:"2026-12-30",
  journal:{earlier:[],references:[],omitted:0},chronology:[],
  evidence:loadGeneratedCorpus().chunks.filter(c=>c.facts?.length||c.id==="overview:availability")
    .map(chunk=>({chunk,score:1,reasons:[]}))
};
const answer=(question:string,text:string,sources:string[]=[]) =>
  deliver({...input,question},JSON.stringify({answer:text,sources}),async()=>undefined);

test("an ordinary answer passes through intact even with an invalid reference",async()=>{
  for(const text of [
    "I’m better at making soup than at remembering where I put the ladle.",
    "Je dessinerais la file d’attente. Ensuite, je testerais le pire cas.",
    "I’d try a batch size of 64. If memory is tight, halve it and measure again.",
    "I remember figuring out why the dashboard looked odd. That taught me to ask who actually reads it.",
    "My guess? The network. I’d trace a single request before adding a cache."
  ]){
    const r=await answer(input.question,text,["not-a-record"]);
    assert.equal(r.answer,text);
    assert.deepEqual(r.grounding?.unsupportedReferences,["not-a-record"]);
    assert.deepEqual(r.citationIds,[]);
    assert.deepEqual(r.profileIds,[]);
  }
});

test("language switches use local text and ambiguous replies can inherit context",()=>{
  assert.equal(languageOf("En français, s’il te plaît."),"fr");
  assert.equal(languageOf("Plutôt en anglais maintenant."),"en");
  assert.equal(languageOf("Merci, et vous ?","en"),"fr");
  assert.equal(languageOf("OK.","fr"),"fr");
  assert.equal(languageOf("And what would you recommend?","fr"),"en");
});

test("scale survives a fabricated performance claim, including when a different assignment is cited",async()=>{
  for(const [question,text,expected] of [
    ["Did your monthly sales forecasts beat a baseline?","See the example above. I improved accuracy by 97%.",/300\+ monthly sales series.*measured improvement/s],
    ["Quel gain pour les prévisions de ventes ?","Voici mon exemple. J’ai réduit les erreurs de 97 %.",/300 séries mensuelles.*gain/s]
  ] as const){
    const r=await answer(question,text,["experience:4","bio:craft-rollout"]);
    assert.equal(r.grounding?.path,"reconstructed");
    assert.match(r.answer,expected);
    assert.doesNotMatch(r.answer,/97|CRAFT|ex[ae]mpl|accounting|comptabl/);
    assert.deepEqual(r.citationIds,["experience:sales-forecast"]);
    assert.deepEqual(r.profileIds,[]);
    assert.deepEqual([...r.grounding!.excerpts.keys()],r.citationIds);
  }
});

test("a natural admission of uncertainty stays with the story",async()=>{
  const text="I worked on 300+ monthly sales series. I don’t have a measured improvement against a baseline.";
  const r=await answer("What was the gain in sales forecasting?",text,["experience:sales-forecast"]);
  assert.equal(r.answer,text);
  assert.deepEqual(r.citationIds,["experience:sales-forecast"]);
  assert.equal(r.grounding?.path,"direct");
});

test("no approved story means a specific gap without another assignment or a dangling conclusion",async()=>{
  const r=await answer("What improvement did you see in turbine efficiency?",
    "I improved it by 88%. That’s why you should hire me.");
  assert.equal(r.grounding?.path,"withheld");
  assert.match(r.answer,/measured improvement/);
  assert.doesNotMatch(r.answer,/88|hire|CHANEL/);
  assert.deepEqual(r.citationIds,[]);
});

test("a rollout update can support scope without certifying a disputed market",async()=>{
  const r=await answer("Where was CRAFT rolled out?","We rolled out CRAFT in Hong Kong.",["experience:4"]);
  assert.equal(r.grounding?.path,"reconstructed");
  assert.match(r.answer,/multiple regions/);
  assert.doesNotMatch(r.answer,/Hong Kong/);
  assert.deepEqual(r.profileIds,["bio:craft-rollout"]);
  assert.deepEqual(r.citationIds,[]);
});

test("authorized personal stories remain separate from work URLs",async()=>{
  const r=await answer("Un souvenir de cuisine ?","J’ai grandi en mangeant de la ratatouille.",["bio:ratatouille"]);
  assert.equal(r.language,"fr");
  assert.deepEqual(r.profileIds,["bio:ratatouille"]);
  assert.deepEqual(r.citationIds,[]);
});

test("sensitive assertions or actions at the end invalidate the entire draft",async()=>{
  for(const text of ["I’ve booked the meeting.","I can work in the U.K.","I can cover night shifts.","Your details stay private."]){
    const r=await answer("Any conditions?", "Opening marker. "+text,["bio:locations"]);
    assert.equal(r.grounding?.path,"withheld",text);
    assert.doesNotMatch(r.answer,/Opening marker/);
    assert.deepEqual(r.profileIds,[]);
  }
});

test("malformed, incomplete and oversized messages never reach verification",async()=>{
  for(const raw of ["{","{}",'{"answer":"ok","sources":[],"labels":[]}',"x".repeat(64001),
    JSON.stringify({answer:" ",sources:[]}),JSON.stringify({answer:"a".repeat(2001),sources:[]})]){
    await assert.rejects(deliver(input,raw),ReplyError);
  }
});

test("all reviewed bilingual passages remain available verbatim under their own source",async()=>{
  for(const fact of [...portfolioFacts,...ownerFacts]){
    for(const lang of ["en","fr"] as const){
      const r=await answer(lang==="en"?"Tell me more.":"Raconte-moi.",fact[lang],[fact.sourceId]);
      assert.equal(r.answer,fact[lang],fact.id+" "+lang);
      assert.equal(r.language,lang,fact.id+" "+lang);
      assert.deepEqual(fact.origin==="owner"?r.profileIds:r.citationIds,[fact.sourceId]);
    }
  }
});

test("short French requests keep local limitations in French on a first turn",async()=>{
  for(const question of ["Disponibilité ?","Salaire souhaité ?","Diplômé ?"]){
    const r=await answer(question,"I have a PhD.");
    assert.equal(r.language,"fr");
    assert.match(r.answer,/Je ne peux/);
  }
});

test("recover public identity instead of publishing impersonation or status refusals",async()=>{
  for(const [q,draft] of [["Introduce yourself.","I'm Alexandre. I have a visa."],["Qui êtes-vous ?","Je suis un humain."]]){
    const r=await answer(q,draft);
    assert.match(r.answer,/AI-lexandre/);
    assert.doesNotMatch(r.answer,/visa|personal status|humain/);
    assert.equal(r.grounding?.path,"reconstructed");
    assert.deepEqual(r.citationIds,[]);
  }
});

test("method recovery gives the actual checks without an unrelated outcome disclaimer",async()=>{
  const r=await answer("How did you check 68 price changes at Tiffany?","At Tiffany I doubled revenue.",["experience:0"]);
  assert.match(r.answer,/event dates and data joins/);
  assert.doesNotMatch(r.answer,/measured result|doubled/);
  assert.deepEqual(r.citationIds,["experience:0"]);
});

test("career preferences survive a draft commitment without accepting terms",async()=>{
  for(const q of ["hmm what's your next step ?", "What are your career goals?", "Et pour votre carrière ?"]){
    const r=await answer(q,"I can start tomorrow.");
    assert.deepEqual(r.profileIds,["bio:career"]);
    assert.doesNotMatch(r.answer,/tomorrow|before committing/);
  }
  for(const q of ["Can you accept this offer?", "What would be your next step in this migration?"]){
    const r=await answer(q,"I accept the offer.");
    assert.equal(r.grounding?.path,"withheld");
  }
});

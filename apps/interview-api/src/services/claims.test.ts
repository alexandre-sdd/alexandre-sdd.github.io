import test from "node:test";
import assert from "node:assert/strict";
import { ROLE_PRESETS, portfolioFacts, type KnowledgeFact, type ScoreSupport } from "@portfolio/interview-core";
import { verifyAnswer, availableMonth } from "./claims.js";
import type { LlmGenerationInput } from "./interview-service.js";

function fixture(id:string,en:string,fr:string,actor:KnowledgeFact["actor"],status:string,aliases:string[]):KnowledgeFact{
  return {id,sourceId:id,assignmentId:id,origin:"portfolio",public:true,provenance:"Synthetic",
    actor,status,en,fr,aliases,measurements:[]};
}
const atlas=[
  fixture("sun","Our team built a solar array prototype with 48 panels.","Notre équipe a conçu un prototype solaire avec 48 panneaux.","team","prototype",["solar array","prototype solaire"]),
  fixture("river","I studied water quality at 12 stations.","J’ai étudié la qualité de l’eau dans 12 stations.","individual","studied",["water quality","qualité de l’eau"]),
  fixture("guide","I led a workshop about maps.","J’ai dirigé un atelier de cartographie.","individual","led",["maps","cartographie"]),
  fixture("night","I recommended a trial with 85 parcels.","J’ai recommandé un essai sur 85 colis.","individual","proposed",["parcels","colis"])
];
const input:LlmGenerationInput={
  question:"Tell me about your work.",role:ROLE_PRESETS[0],turn:1,history:[],
  journal:{earlier:[],references:[],omitted:0},chronology:[],asOf:"2026-10-10",
  evidence:[...atlas,...portfolioFacts].map(f=>({
    chunk:{id:f.sourceId,title:atlas.includes(f)?"Engineer at Lynx":"Portfolio",sourceType:"experience",
      sourceId:atlas.includes(f)?"Lynx:Engineer":["sales-forecast","craft"].includes(f.assignmentId)?"CHANEL:Analyst":f.assignmentId,text:f.en,assignmentId:f.assignmentId,facts:[f],
      section:"Work",publicUrl:"/work/",citationLabel:"Work",evidenceStrength:"core"},score:1,reasons:[]
  }))
};
const generous:ScoreSupport=async()=>({entailment:1,contradiction:0,neutral:0});
function verify(answer:string,refs:string[]=[],language="en",params:Partial<LlmGenerationInput>={},score:ScoreSupport=generous){
  return verifyAnswer({...input,...params},answer,refs,language,score);
}

test("unrelated links and ordinary storytelling require no local inference",async()=>{
  for(const answer of [
    "I’d choose a faster queue. I’d test it on 5% of the traffic before expanding.",
    "Forward Deployed Engineering appeals to me.",
    "J’adore les nouilles. Elles sont plus longues que ma liste de courses.",
    "I learned to ask for the raw export first. That’s made me a better listener.",
    "If we doubled capacity, I’d measure the queue before changing the algorithm.",
    "I can’t confirm whether we improved accuracy by 9%.",
    "Je ne sais pas si on a déployé le prototype.",
    "When you say deployed, do you mean a pilot or general availability?",
    "I’d discuss the tradeoffs with the head of sales."
  ]){
    const r=await verify(answer,["missing","river"],"en",{},async()=>assert.fail("ordinary conversation was scored"));
    assert.equal(r.reason,undefined,answer);
    assert.deepEqual(r.unsupportedReferences,["missing","river"]);
  }
});

test("supports adjacent distinct work without cross-assignment measurement transfer",async()=>{
  const text="Our team built a solar array prototype with 48 panels. I studied water quality at 12 stations.";
  const r=await verify(text,["sun","river","guide","bad"]);
  assert.equal(r.reason,undefined);
  assert.deepEqual(r.citationIds,["sun","river"]);
  assert.deepEqual(r.unsupportedReferences,["guide","bad"]);
  for(const text of [
    "I studied water quality at 48 stations.","I studied water quality at 12 stations per hour.",
    "We measured water quality using 48 panels.","I studied water quality at 12 sensors.",
    "I’d rerun the model, since I cut errors by 21%.","I cut errors by 21 percent."
  ])assert.ok((await verify(text,["sun","river"])).reason,text);
});

test("an owner update supports a later team stage without licensing an individual claim, geography or a present condition",async()=>{
  const refs=["experience:4","bio:craft-rollout"];
  const r=await verify("We rolled out CRAFT across multiple regions.",refs);
  assert.equal(r.reason,undefined);
  assert.deepEqual(r.profileIds,["bio:craft-rollout"]);
  assert.deepEqual(r.citationIds,[]);
  for(const text of ["I deployed CRAFT.","We rolled out CRAFT to Brazil.","CRAFT is still used by finance teams daily.",
    "I built CRAFT with other engineers.","I managed the finance team at CHANEL."])
    assert.ok((await verify(text,refs)).reason,text);
});

test("scope and responsibility remain distinct from an experiment or a recommendation",async()=>{
  for(const text of [
    "I built the solar array.","I built the solar array by myself.","Our team deployed the solar array prototype.",
    "I led a trial with 85 parcels.","I managed the team responsible for maps.",
    "I managed an engineering team.","I have direct reports.","On a déployé le prototype solaire.",
    "My team improved solar array output.","I led water quality testing.",
    "Our team shipped it into production.","J’ai piloté les essais du prototype solaire.",
    "The solar array was used by customers.","I led a workshop at Lynx with 80 staff."
  ])assert.ok((await verify(text,atlas.map(a=>a.id))).reason,text);
  assert.equal((await verify("I led a workshop about maps.",["guide"])).reason,undefined);
});

test("advice cannot hide status, salary, credential or action assertions",async()=>{
  for(const text of [
    "I’d try a pilot. I currently work at Lynx.","Je travaille chez Lynx.","I hold a PhD.",
    "I’m a certified accountant.","I earn €90,000.","My expected compensation is $110k.",
    "I’m happy to discuss it. I accept the salary.","J’ai déjà réservé le créneau.",
    "I can’t confirm my status. I do have a work permit.","I’m available immediately.",
    "I can discuss timing. Yes."
  ])assert.ok((await verify(text,[],"en",{question:"Can you work on site?"})).reason,text);
});

test("month precision is public only while current and personal start promises stay separate",async()=>{
  const availability={...input.evidence[0].chunk,id:"overview:availability",facts:undefined,
    text:"Alexandre can start full-time work in August 2030."};
  const params={...input,chronology:[{chunk:availability,score:1,reasons:[]}]};
  assert.equal(availableMonth(params,"fr"),"août 2030");
  assert.equal(availableMonth({...params,asOf:"2030-09-01"},"en"),undefined);
  assert.ok((await verify("Available from June 2028.",[],"en",params)).reason);
  const r=await verify("Available from August 2030.",[],"en",params);
  assert.equal(r.reason,undefined);
  assert.deepEqual(r.citationIds,["overview:availability"]);
});

test("weak support only flags an otherwise verified claim",async()=>{
  const r=await verify("I examined water quality at 12 stations.",["river"],"en",{},
    async()=>({entailment:.02,neutral:.97,contradiction:.01}));
  assert.equal(r.reason,undefined);
  assert.ok(r.checks.length);
  assert.deepEqual(r.citationIds,["river"]);
});

test("bilingual scale never substantiates an improvement or a sibling workflow",async()=>{
  const refs=["experience:4","experience:sales-forecast","bio:craft-review"];
  for(const [text,lang] of [
    ["I designed methods for 300+ monthly sales series.","en"],
    ["Je travaillais sur plus de 300 séries mensuelles de ventes.","fr"]
  ]){
    const r=await verify(text,refs,lang);
    assert.equal(r.reason,undefined,text);
    assert.deepEqual(r.citationIds,["experience:sales-forecast"]);
  }
  for(const [text,lang] of [
    ["I improved sales forecasts by 300%.","en"],
    ["J’ai amélioré la prévision des ventes de 300 %.","fr"],
    ["I reviewed the flags with finance for the sales forecasts.","en"],
    ["I worked on the sales forecasts using 30 million accounting entries.","en"],
    ["I developed a custom algorithm for the monthly sales series.","en"]
  ])assert.ok((await verify(text,refs,lang)).reason,text);
});

test("review: employer overlap does not establish a role, outcome, location or degree",async()=>{
  const refs=["experience:4","experience:sales-forecast","bio:craft-rollout","education:0"];
  for(const sentence of [
    "I led an acquisition at CHANEL.","I managed all of CHANEL’s finance teams for CRAFT.",
    "I led the CRAFT deployment.","I built CRAFT to forecast sales.",
    "We applied anomaly detection to the sales forecasts.","I reviewed accounting entries for the sales forecasts.",
    "CRAFT is in production.","CRAFT was never deployed.","Finance teams use CRAFT every day.",
    "Les équipes financières utilisent toujours CRAFT.","We rolled CRAFT out in Japan.",
    "I helped deploy CRAFT across Brazil.","We deployed CRAFT in the United States.","We deployed CRAFT last year.",
    "I completed my MS in Business Analytics in December 2026.","I have a Columbia MS in Business Analytics.",
    "I built CRAFT for fewer than 30M accounting entries.","I built CRAFT for 30M sales entries.",
    "I started CRAFT in May 2025.","My OPT is valid.","That's fine with me."
  ]){
    const r=await verify(sentence,refs,"en",{question:"Can you accept $100k?"});
    assert.ok(r.reason,sentence);
  }
});

test("review: technical actions, imperatives and ordinary role verbs remain conversational",async()=>{
  for(const sentence of [
    "I managed to fix the problem by listening first.","I was alone with a spreadsheet. It had unresolved issues.",
    "J’ai lancé une discussion avec les équipes.","First, try 2 different approaches.",
    "J’envoie une requête à l’API.","I send a test request to the API.",
    "Je rappelle toujours les limites des données.","Never share private data in a chat.",
    "J’ai appelé mon tableur Espoir, il plante toujours au mauvais moment.",
    "I run a small benchmark and look for the bottleneck."
  ])assert.equal((await verify(sentence,[],"en",{question:"Tell me about CRAFT."})).reason,undefined,sentence);
});

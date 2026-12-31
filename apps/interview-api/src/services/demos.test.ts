import test from "node:test";
import assert from "node:assert/strict";
import { loadGeneratedCorpus, ROLE_PRESETS } from "@portfolio/interview-core";
import { openable } from "../../../../interview/demos.js";
import { deliver } from "./delivery.js";
import { createInterviewService } from "./interview-service.js";
import { shareDeployment } from "./answers.js";
import { generationMessages } from "./openai-service.js";
import type { LlmGenerationInput } from "./interview-service.js";
type ConversationTurn=LlmGenerationInput["history"][number];

const corpus=loadGeneratedCorpus().chunks;
const demos=openable.map(d=>({chunk:corpus.find(c=>c.id===d.source)!,score:0,reasons:[]}));
const input=(question:string,history:ConversationTurn[]=[]):LlmGenerationInput=>({
  question,role:ROLE_PRESETS[0],history,turn:1+history.length/2,asOf:"2026-12-31",
  journal:{earlier:[],references:[],omitted:0},evidence:[],chronology:demos
});
const reply=(i:LlmGenerationInput,answer:string)=>deliver(i,JSON.stringify({claims:[],alternative:null,answer,sources:[]}),async()=>undefined);

test("every demo has a published record in the corpus",()=>{
  for(const d of demos)assert.ok(d.chunk);
  assert.deepEqual(demos.map(d=>d.chunk.projectId),["tomorrow-you","condorchito","zeit-project"]);
});

test("a mixed request carries the list of what can be opened, other questions do not",()=>{
  const sent=(i:LlmGenerationInput)=>JSON.stringify(generationMessages(i));
  assert.match(sent(input("Can I try one of your projects, and which one used voice AI?")),/canBeOpened/);
  assert.doesNotMatch(sent(input("Which project used voice AI?")),/canBeOpened/);
});

test("an answer that offers nothing to open gets the next demo and its link",async()=>{
  const q="Can I try one of your projects, and which one used voice AI?";
  const r=await reply(input(q),"I’d start with the hospital prototype.");
  assert.match(r.answer,/Tomorrow You/);
  assert.deepEqual(r.citationIds,["project:tomorrow-you:summary"]);
  const next=await reply(input(q,[{role:"user",content:"Can I try a demo?"},{role:"assistant",content:"Tomorrow You is a live app."}]),"I’d start with the hospital prototype.");
  assert.match(next.answer,/Condorchito/);
  assert.deepEqual(next.citationIds,["project:condorchito:replay-and-calendar-privacy"]);
});

test("help with the deployment is not attributed to engineers",()=>{
  for(const [from,to] of [
    ["I helped deploy it to production with help from other engineers.","I helped deploy it to production with help from others."],
    ["I helped deploy it with other engineers on the team.","I helped deploy it with others."],
    ["J’ai aidé à le déployer avec d’autres ingénieurs.","J’ai aidé à le déployer avec d’autres personnes."],
    ["I worked with other engineers to check the code.","I worked with other engineers to check the code."]
  ])assert.equal(shareDeployment(from),to);
});

test("asked only for a demo, the service answers from the list without a model call",async()=>{
  const service=createInterviewService({useMockResponses:false,retrievalTopK:10} as never,
    {generate:async()=>{throw new Error("no model call expected");}} as never);
  const history:ConversationTurn[]=[];
  for(const [question,project,name] of [
    ["Can i try one of your projects?","tomorrow-you","Tomorrow You"],["another demo?","condorchito","Condorchito"],["The demo of another project ?","zeit-project","Zeit"]
  ]){
    const r=await service.answerQuestion({question,history});
    assert.match(r.answer,new RegExp(name));
    assert.deepEqual(r.citations.map(c=>c.projectId),[project]);
    history.push({role:"user",content:question},{role:"assistant",content:r.answer});
  }
});

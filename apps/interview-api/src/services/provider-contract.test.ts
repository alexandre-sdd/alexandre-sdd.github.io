import test from "node:test";
import assert from "node:assert/strict";
import { buildApp } from "../app.js";
import { loadConfig } from "../config.js";
import { createOpenAiInterviewService } from "./openai-service.js";

// Exercise the installed Responses SDK and its event parser against a local
// transport. No credentials, real requests, or model-generated fixtures.
test("one SDK call per turn, with the same checked wording in JSON and SSE", async t => {
  let calls=0;
  let excerpt="";
  let id="";
  const unsafe="I personally delivered the service to 991284 clients.";
  const fake:typeof fetch=async (_url, init) => {
    calls++;
    const req=JSON.parse(String(init?.body));
    assert.equal(req.store,false);
    assert.equal(req.text.format.type,"json_schema");
    assert.equal(req.text.format.strict,true);
    const {conversation,published}=JSON.parse(req.input[1].content);
    assert.equal(conversation.manualFocus,undefined);
    assert.equal(conversation.visitor.turn,2);
    assert.equal(conversation.earlierVisitorStatements[0].text,"We are comparing two options.");
    const source=published[0];
    id=source.sourceId;
    assert.equal(typeof id,"string");
    excerpt=source.sentences[0].text;
    const text=JSON.stringify({
      language:"en",brief:{activeNumbers:[],activeTurns:[1,2],compact:false,maxWords:null},
      groups:[
        {scope:"example",focus:"second one",parts:[
          {kind:"portfolio",sourceId:id,sentence:1,visitorTurns:[],text:excerpt}]},
        {scope:"example",focus:"verified",parts:[
          {kind:"portfolio",sourceId:id,sentence:1,visitorTurns:[],text:unsafe}]}
      ],
      labels:[{turn:2,kind:"correction"}],followUps:[]
    });
    const output=[{type:"message",id:"msg_fake",role:"assistant",status:"completed",
      content:[{type:"output_text",text,annotations:[],logprobs:[]}]}];
    const response={id:"resp_fake",object:"response",status:"completed",output,
      usage:{input_tokens:40,output_tokens:20,total_tokens:60}};
    if(!req.stream) return Response.json(response);
    const events=[
      {type:"response.created",response:{...response,output:[],status:"in_progress"}},
      {type:"response.output_item.added",output_index:0,item:{...output[0],content:[]}},
      {type:"response.content_part.added",output_index:0,content_index:0,part:{...output[0].content[0],text:""}},
      ...Array.from(text.matchAll(/.{1,13}/gs),([delta])=>({
        type:"response.output_text.delta",output_index:0,content_index:0,delta
      })),
      {type:"response.completed",response}
    ];
    return new Response(events.map(event=>"data: "+JSON.stringify(event)+"\n\n").join(""),{
      headers:{"content-type":"text/event-stream"}
    });
  };
  const config={...loadConfig(),useMockResponses:false,openaiApiKey:"test-only",openaiBaseUrl:"https://fixture.invalid/v1",rateLimitMax:0,requestLogging:false};
  const app=buildApp(config,createOpenAiInterviewService(config,fake));
  t.after(()=>app.close());
  const payload={question:"Only the second one is relevant now. What can be verified?",
    journal:{earlier:[{turn:1,text:"We are comparing two options."}],omitted:0,references:[],labels:[{turn:1,kind:"opening"}]}};
  assert.equal((await app.inject("/v1/config")).json().protocol,"semantic-v2");
  const direct=await app.inject({method:"POST",url:"/v1/interview/respond",payload});
  assert.equal(calls,1);
  assert.equal(direct.json().origin,"provider");
  const stream=await app.inject({method:"POST",url:"/v1/interview/stream",payload});
  assert.equal(calls,2);
  assert.ok(!stream.body.includes(unsafe));
  assert.ok(!direct.body.includes(unsafe));
  const events=stream.body.trim().split("\n\n").map(frame=>JSON.parse(frame.slice(6)));
  assert.equal(events[0].protocol,"semantic-v2");
  assert.equal(events[0].role.id,"auto");
  assert.equal(events.at(-1).type,"done");
  const result=events.at(-1).payload;
  assert.deepEqual(result,direct.json());
  assert.equal(result.grounding,"partial");
  assert.deepEqual(result.related,[]);
  assert.deepEqual(result.diagnostics.decisions.map((d:any)=>d.outcome),["released","gap"]);
  assert.deepEqual(result.followUps,[]);
  assert.equal(result.citations[0].id,id);
  assert.equal(result.citations[0].excerpt,excerpt);
  assert.equal(result.protocol,"semantic-v2");
  assert.equal(result.answer,events.slice(1,-1).map(e=>e.text).join(""));
  assert.ok(result.answer.includes(excerpt));
  assert.match(result.answer,/can’t verify/);
  assert.deepEqual(result.usage,{inputTokens:40,outputTokens:20});
  assert.deepEqual(result.memoryState.labels,[{turn:1,kind:"opening"},{turn:2,kind:"correction"}]);
});

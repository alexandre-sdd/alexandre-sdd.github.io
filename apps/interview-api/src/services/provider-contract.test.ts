import test from "node:test";
import assert from "node:assert/strict";
import { buildApp } from "../app.js";
import { loadConfig } from "../config.js";
import { createOpenAiInterviewService } from "./openai-service.js";

const config={...loadConfig(),useMockResponses:false,openaiApiKey:"test-only",openaiModel:"gpt-5.4-mini",
  openaiBaseUrl:"https://fixture.invalid/v1",rateLimitMax:0,requestLogging:false};
const payload={question:"Did you measure a gain in sales forecasting?",
  journal:{earlier:[{turn:1,text:"Compare two options."}],omitted:0,references:[],labels:[{turn:1,kind:"opening"}]}};
const draft=JSON.stringify({claims:[],alternative:null,answer:"Private prefix. I improved accuracy by 97%.",sources:["experience:sales-forecast","bad-id"]});
const wire=(event:unknown)=>new TextEncoder().encode("data: "+JSON.stringify(event)+"\n\n");

function transport(mode:string, requests:any[], pause?:()=>Promise<void>):typeof fetch {
  return async (_,init)=>{
    requests.push(JSON.parse(String(init?.body)));
    if(mode==="http")return new Response("private failure marker",{status:429});
    const raw=mode==="malformed"?draft.slice(0,-1):draft;
    const message={type:"message",id:"msg_fake",role:"assistant",status:"completed",
      content:[{type:"output_text",text:mode==="mismatch"?raw+" ":raw,annotations:[]}]};
    const response={id:"resp_fake",object:"response",status:"completed",
      output:mode==="duplicate"?[message,message]:[message],usage:{input_tokens:40,output_tokens:20,total_tokens:60}};
    const body=new ReadableStream<Uint8Array>({async start(controller){
      for(const [delta] of raw.matchAll(/.{1,11}/gs))
        controller.enqueue(wire({type:"response.output_text.delta",output_index:0,content_index:0,delta}));
      await pause?.();
      if(mode==="aborted"){controller.error(Error("private failure marker"));return;}
      if(mode!=="eof")controller.enqueue(wire({type:"response."+ (mode==="incomplete"?"incomplete":"completed"),response}));
      controller.close();
    }});
    return new Response(body,{headers:{"content-type":"text/event-stream"}});
  };
}
const events=(s:string)=>s.trim().split("\n\n").map(frame=>JSON.parse(frame.slice(6)));

test("one private SDK stream, strict candidate schema and identical atomic JSON/SSE delivery",async t=>{
  const requests:any[]=[];
  const app=buildApp(config,createOpenAiInterviewService(config,transport("ok",requests)));
  t.after(()=>app.close());
  const direct=await app.inject({method:"POST",url:"/v1/interview/respond",payload});
  const stream=await app.inject({method:"POST",url:"/v1/interview/stream",payload});
  assert.equal(requests.length,2);
  for(const request of requests){
    assert.equal(request.model,"gpt-5.4-mini");
    assert.equal(request.store,false);
    assert.equal(request.stream,true);
    assert.equal(request.tools,undefined);
    assert.equal(request.text.format.strict,true);
    assert.deepEqual(Object.keys(request.text.format.schema.properties),["answer","sources","claims","alternative"]);
    assert.equal(JSON.parse(request.input[1].content).conversation.visitor.turn,2);
  }
  const frames=events(stream.body);
  assert.deepEqual(frames.map(f=>f.type),["meta","token","done"]);
  assert.deepEqual(frames[2].payload,direct.json());
  const result=direct.json();
  assert.equal(result.origin,"provider");
  assert.equal(result.grounding,"reconstructed");
  assert.equal(result.answer,frames[1].text);
  assert.match(result.answer,/300\+ monthly/);
  assert.doesNotMatch(stream.body+direct.body,/Private prefix|97%|bad-id/);
  assert.equal(result.diagnostics.unsupportedReferences,1);
  assert.deepEqual(result.citations.map((c:any)=>c.id),["experience:sales-forecast"]);
  assert.equal(result.memoryState.recentSources[0].title,result.citations[0].title);
  assert.deepEqual(result.usage,{inputTokens:40,outputTokens:20});
});

test("a parseable prefix remains private until provider completion",async()=>{
  let finish!:()=>void, pending!:()=>void;
  const gate=new Promise<void>(resolve=>{finish=resolve;});
  const seen=new Promise<void>(resolve=>{pending=resolve;});
  const llm=createOpenAiInterviewService(config,transport("ok",[],()=>{pending();return gate;}));
  const {createInterviewService}=await import("./interview-service.js");
  const frames:string[]=[];
  const run=createInterviewService(config,llm).streamQuestion({question:payload.question},frame=>{frames.push(frame.type);});
  await seen;
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(frames,["meta"]);
  finish();
  await run;
  assert.deepEqual(frames,["meta","token","done"]);
});

for(const mode of ["http","eof","aborted","malformed","incomplete","mismatch","duplicate"]){
  test("no retry, leak, citation or invented memory after "+mode,async t=>{
    const requests:any[]=[];
    const app=buildApp(config,createOpenAiInterviewService(config,transport(mode,requests)));
    t.after(()=>app.close());
    for(const url of ["/v1/interview/respond","/v1/interview/stream"]){
      const res=await app.inject({method:"POST",url,payload:{question:"Que pouvez-vous dire de votre parcours ?"}});
      const result=url.endsWith("stream")?events(res.body).at(-1).payload:res.json();
      assert.equal(result.origin,"fallback");
      assert.equal(result.unanswered,true);
      assert.equal(result.language,"fr");
      assert.deepEqual(result.citations,[]);
      assert.deepEqual(result.memoryState.recentSources,[]);
      assert.doesNotMatch(res.body,/Private prefix|97%|bad-id|private failure marker/);
    }
    assert.equal(requests.length,2);
  });
}

test("repair follows the visitor's graduation question through a rejected topic and an unanswered turn",async t=>{
  const requests:any[]=[];
  const app=buildApp(config,createOpenAiInterviewService(config,transport("ok",requests)));
  t.after(()=>app.close());
  const history=[
    {role:"user",content:"When are you graduating?"},
    {role:"assistant",content:"I worked on the CUIMC simulator."}
  ];
  const objection="Why are you talking about CUIMC this is not what I asked";
  const correction={question:objection,history};
  const retry={question:"you're fialing bruv",history,journal:{
    earlier:[{turn:2,text:objection,unanswered:true}],recentTurns:[1],omitted:0,references:["experience:1"]}};
  for(const payload of [{question:history[0].content},correction,retry]){
    const response=await app.inject({method:"POST",url:"/v1/interview/stream",payload});
    assert.equal(response.statusCode,200);
    const final=events(response.body).at(-1).payload;
    assert.match(final.answer,/finished.*Columbia.*December 2026/);
    assert.deepEqual(final.citations.map((c:any)=>c.id),["education:0"]);
    assert.equal(final.unanswered,false);
    const sent=JSON.parse(requests.at(-1).input[1].content);
    assert.ok(sent.published.length && sent.published.every((c:any)=>c.type==="education"));
    assert.deepEqual(sent.conversation.previousCitationHints,[]);
  }
  assert.equal(requests.length,3);
});

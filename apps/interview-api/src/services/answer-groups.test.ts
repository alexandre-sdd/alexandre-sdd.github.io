import test from "node:test";
import assert from "node:assert/strict";
import { ROLE_PRESETS, loadGeneratedCorpus } from "@portfolio/interview-core";
import { checkedReply, ReplyError } from "./checked-reply.js";
import type { LlmGenerationInput } from "./interview-service.js";
import { createInterviewService } from "./interview-service.js";
import { loadConfig } from "../config.js";

const source={...loadGeneratedCorpus().chunks[0],id:"study",title:"Field report",
  sourceType:"project" as const,text:"A team mapped the river. They took 8 samples."};
const input:LlmGenerationInput={
  question:"Which river study and what accreditation?",turn:1,history:[],role:ROLE_PRESETS[0],
  asOf:"2026-01-01",journal:{earlier:[],references:[],omitted:0},chronology:[],
  evidence:[{chunk:source,score:1,reasons:[]}]
};
const part=(kind:string,text="")=>({kind,text,sentence:null,sourceId:null,visitorTurns:[1]});
const cite=(text:string,sentence=1)=>({...part("portfolio",text),sourceId:"study",sentence});
const group=(scope:string,focus:string|null,...parts:unknown[])=>({scope,focus,parts});
const fact=group("example","river study",cite("A team mapped the river."));
const gap=group("limitation","accreditation",part("limitation","unknown"));
const encode=(groups:unknown[],language="en",maxWords:number|null=null)=>JSON.stringify({
  groups,language,brief:{compact:false,maxWords,activeTurns:[1],activeNumbers:[]},
  labels:[],followUps:["Can you show a different product?"]
});
// A mistaken verifier must not override structural and numeric safeguards.
const permissive=async()=>({entailment:1,neutral:0,contradiction:0});
const run=(groups:unknown[],data=input)=>checkedReply(data,undefined,permissive).finish(encode(groups));

test("an explicit evidence gap stays scoped and separate from the supported claim",async()=>{
  const result=await run([fact,gap]);
  assert.match(result.answer,/mapped the river/);
  assert.match(result.answer,/accreditation/);
  assert.deepEqual(result.citationIds,["study"]);
  assert.deepEqual(result.followUps,[]);
  assert.equal(result.grounding?.path,"partial");
  assert.deepEqual(result.grounding?.decisions.map(d=>d.reason),["verified","unknown"]);
});

test("unknown status and identity have no adjacent project pitch or follow-ups",async()=>{
  for(const [question,scope,speech] of [
    ["Is the candidate licensed to practice here?","limitation",part("limitation","unknown")],
    ["Who is speaking to me?","introduction",part("identity")],
    ["Do you have permission to work in the US?","limitation",part("limitation","unknown")]
  ] as const){
    const result=await run([group(scope,null,speech,cite("A team mapped the river."))],{...input,question});
    assert.doesNotMatch(result.answer,/river|yes|authorized/i);
    assert.deepEqual(result.followUps,[]);
    assert.deepEqual(result.citationIds,[]);
    assert.match(result.answer,scope==="introduction"?/AI guide/:/doesn’t confirm/);
  }
});

test("a missing record in a French answer leaves just the independent verified source",async()=>{
  const emitted:string[]=[];
  const gate=checkedReply({...input,question:"Et la rivière et le permis ?"},s=>{emitted.push(s);},permissive);
  const a=await gate.finish(encode([
    group("example","la rivière",cite("Une équipe a cartographié la rivière.")),
    group("example","le permis",cite("They took 8 samples.",2),cite("Confidential draft",99))
  ],"fr"));
  assert.equal(a.grounding?.path,"partial");
  assert.deepEqual(emitted,[a.answer]);
  assert.match(a.answer,/rivière.*\n\nJe ne peux pas confirmer.*permis/);
  assert.doesNotMatch(a.answer,/samples|Confidential/);
  assert.deepEqual(a.grounding?.excerpts.get("study"),["A team mapped the river."]);
  assert.deepEqual(a.grounding?.decisions[1],{group:2,reason:"sentence",outcome:"gap"});
});

test("invalid anchors, a shared dependency or a word ceiling cannot release a fragment",async()=>{
  for(const groups of [
    [fact,{...gap,focus:"not in the visitor question"}],
    [fact,{...gap,focus:"river"}],
    [group("example",null,cite("A team mapped the river."),cite("Unless the grant expires.",0))],
    [group("advice","river study",part("proposal","You could proceed.")),gap],
    [group("advice","river study",part("proposal","It is always")),group("advice","accreditation",part("proposal","safe."))]
  ]){
    const result=await run(groups);
    assert.equal(result.grounding?.path,"withheld");
    assert.deepEqual(result.citationIds,[]);
    assert.doesNotMatch(result.answer,/mapped|proceed|always/);
  }
  const short=await checkedReply(input).finish(encode([fact,gap],"en",5));
  assert.equal(short.grounding?.decisions.at(-1)?.reason,"limit");
  assert.deepEqual(short.citationIds,[]);
});

test("unsupported polarity, ownership and units fail even with a permissive verifier",async()=>{
  for(const [claim,sentence,reason] of [
    ["Yes. A team mapped the river.",1,"voice"],
    ["Oui, une équipe a cartographié la rivière.",1,"voice"],
    ["Alexandre mapped the river alone.",1,"attribution"],
    ["They took 8 samples a month.",2,"measurement"],
    ["They took 8 measurements.",2,"measurement"]
  ] as const){
    const a=await run([group("example",null,cite(claim,sentence))]);
    assert.equal(a.grounding?.decisions[0].reason,reason,claim);
    assert.equal(a.grounding?.path,"withheld");
  }
});

test("a bad paraphrase cannot authorize an unrelated replacement quote or source",async()=>{
  const invalid=group("example",null,cite("A museum funded everything."));
  for(const score of [async()=>undefined,async()=>({entailment:0,neutral:1,contradiction:0})]){
    const a=await checkedReply(input,undefined,score).finish(encode([invalid]));
    assert.equal(a.grounding?.path,"withheld");
    assert.deepEqual(a.citationIds,[]);
    assert.doesNotMatch(a.answer,/museum|river/);
    assert.ok(["unsupported","unscored"].includes(a.grounding!.decisions[0].reason));
  }
});

test("invalid drafts and transport errors expose only a bounded failure code",async()=>{
  const config={...loadConfig(),useMockResponses:false};
  for(const failure of ["schema","provider"]){
    let attempts=0;
    const service=createInterviewService(config,{async generate(req){
      attempts++;
      if(failure==="schema")return checkedReply(req).finish("rejected raw draft");
      throw new Error("transport details");
    }});
    const result=await service.answerQuestion({question:input.question});
    assert.equal(attempts,1);
    assert.equal(result.origin,"fallback");
    assert.deepEqual(result.diagnostics,{failure});
    assert.doesNotMatch(JSON.stringify(result),/rejected raw draft|transport details/);
  }
  await assert.rejects(checkedReply(input).finish("x".repeat(64001)),
    e=>e instanceof ReplyError && e.code==="size");
});

test("a label update does not erase another constraint from that same turn",async()=>{
  const service=createInterviewService({...loadConfig(),useMockResponses:false},{async generate(){
    return {answer:"Which option?",labels:[{turn:1,kind:"objective"}]};
  }});
  const result=await service.answerQuestion({question:"What about the second option?",
    journal:{earlier:[{turn:1,text:"Compare two sites but exclude overnight work."}],references:[],omitted:0,
      labels:[{turn:1,kind:"exclusion"}]}});
  assert.deepEqual(result.memoryState.labels?.map(l=>l.kind),["exclusion","objective"]);
});

test("separately labelled proposals cannot speak for the candidate or promise external action",async()=>{
  for(const text of ["I can relocate tomorrow.","We will submit the form.","Je peux accepter ce contrat."]){
    const result=await run([group("advice",null,part("proposal",text))]);
    assert.equal(result.grounding?.path,"withheld");
  }
});

test("advice and leading questions cannot attest to credentials or completed actions",async()=>{
  for(const [scope,kind,text] of [
    ["advice","proposal","Your application has been processed."],
    ["advice","proposal","The applicant is a certified interpreter."],
    ["advice","proposal","Vous pourriez vérifier. Le candidat a obtenu un doctorat."],
    ["advice","proposal","I’ll forward your file."],
    ["clarification","conversation","The guide holds a license, right?"]
  ]){
    const result=await run([group(scope,null,part(kind,text))]);
    assert.equal(result.grounding?.path,"withheld",text);
  }
  const question="Quel scénario voulez-vous comparer ?";
  assert.equal((await run([group("clarification",null,part("conversation",question))])).answer,question);
});

test("qualified milestones cannot become finished results even when the verifier agrees",async()=>{
  const data={...input,evidence:[{...input.evidence[0],chunk:{...source,
    text:"A prototype reached pre-release testing."}}]};
  for(const claim of ["The platform was released.","La plateforme a été déployée."]){
    const result=await run([group("example",null,cite(claim))],data);
    assert.equal(result.grounding?.decisions[0].reason,"status");
  }
});

test("numeric placeholders obey earlier corrections even outside equations",async()=>{
  const data:LlmGenerationInput={...input,turn:3,question:"Which capacity should we use?",
    history:[{role:"user",content:"Allow 42 seats."},{role:"assistant",content:"Recorded."},
      {role:"user",content:"Change to 35 seats."},{role:"assistant",content:"Understood."}],
    journal:{...input.journal,labels:[{turn:2,kind:"correction"}]}};
  for(const id of ["t1n1","t2n1"]){
    const proposal={...part("proposal","You could reserve {{"+id+"}} seats."),visitorTurns:[1,2,3]};
    const body=JSON.parse(encode([group("advice",null,proposal)]));
    body.brief.activeTurns=[1,2,3];
    body.brief.activeNumbers=["t1n1","t2n1"];
    const result=await checkedReply(data,undefined,permissive).finish(JSON.stringify(body));
    assert.equal(result.grounding?.decisions[0].reason,id==="t1n1"?"correction":"verified");
    assert.doesNotMatch(result.answer,/42/);
  }
});

test("punctuation inside a name does not detach the unit from its quantity",async()=>{
  const data={...input,evidence:[{...input.evidence[0],chunk:{...source,
    text:"The lab ran 4 Go!Green simulations. Results varied."}}]};
  const text="The lab ran 4 Go!Green simulations.";
  assert.equal((await run([group("example",null,cite(text))],data)).answer,text);
});

import test from "node:test";
import assert from "node:assert/strict";
import type { AppConfig } from "../config.js";
import { createInterviewService, type LlmGenerationInput } from "./interview-service.js";
import { generationMessages } from "./openai-service.js";
import { deliver } from "./delivery.js";

let text="";
let seen:LlmGenerationInput;
const service=createInterviewService({useMockResponses:false,retrievalTopK:8} as AppConfig,{generate(input){
  seen=input;
  return deliver(input,JSON.stringify({answer:text,sources:[],claims:[],alternative:null}));
}});
const say=(question:string,draft:string,extra={})=>{text=draft;return service.answerQuestion({question,...extra} as never);};
const supplied=()=>[...seen.evidence,...seen.chronology].map(m=>m.chunk.id);
const refusal=/^I (?:can’t|don’t have)[^.]*\.$|^Je (?:ne peux|n’ai) pas[^.]*\.$/;

test("open questions supply the work itself and the later CHANEL deployment",async()=>{
  for(const q of ["I am recruiting for a Junior FDE what would make you a good fit","What is alexandre professional background",
    "can you talk to me about a project you did","can you talk to me about a project you're proud of",
    "Do you have production experience?","What did you do at Chanel?","Parlez-moi de votre parcours"]){
    await say(q,"I like hard problems.");
    assert.ok(supplied().includes("experience:4"),q);
    assert.ok(seen.owner?.some(f=>f.sourceId==="bio:craft-build"&&f.status==="deployed"),q);
  }
  for(const q of ["What is a random forest?","Give me an idea for a project I could do","Write a poem about cooking"]){
    await say(q,"Sure.");
    assert.deepEqual([...supplied(),...seen.owner??[]],[],q);
  }
});

test("do it and a definition answer the question that got no reply",async()=>{
  const first="I am recruiting for a Junior FDE what would make you a good fit";
  const journal={earlier:[{turn:1,text:first,unanswered:true}],recentTurns:[],omitted:0,references:[]};
  for(const q of ["Do it","Go ahead.","Yes please","FDE = Forward Deployed Engineer","Vas-y"]){
    await say(q,"I like sitting with a client.",{journal});
    assert.ok(supplied().includes("experience:2"),q);
    assert.equal(JSON.parse(generationMessages(seen)[1].content as string).conversation.unansweredRequestToRevisit,first);
  }
  const chain={...journal,earlier:[...journal.earlier,{turn:2,text:"Do it",unanswered:true}]};
  await say("FDE = Forward Deployed Engineer","I like sitting with a client.",{journal:chain});
  assert.equal(JSON.parse(generationMessages(seen)[1].content as string).conversation.unansweredRequestToRevisit,first);
  // After a real answer the same words are a new instruction.
  await say("Do it","Done thinking.",{history:[{role:"user",content:first},{role:"assistant",content:"I like clients."}]});
  assert.equal(JSON.parse(generationMessages(seen)[1].content as string).conversation.unansweredRequestToRevisit,undefined);
});

test("one invented sentence costs that sentence and whatever leans on it",async()=>{
  const start="I like working close to the client. At CHANEL I designed CRAFToDEX and helped deploy it to production.";
  const end="At SIGMA I built 5 dashboards for negotiation teams.";
  const r=await say("What would make you a good fit?",start+" I led a team of 40 engineers. That doubled revenue. "+end);
  assert.equal(r.answer,start+" "+end);
  assert.equal(r.diagnostics.recovery,"trimmed");
  const unsafe=await say("What would make you a good fit?",start+" I accept your offer. "+end);
  assert.doesNotMatch(unsafe.answer,/accept your offer|5 dashboards/);
});

test("recovery leads with work suited to the visitor and does not repeat it",async()=>{
  const draft="I hired 90 people.";
  assert.match((await say("I need a forward deployed engineer, why are you a good fit?",draft)).answer,/Nantes/);
  assert.match((await say("We're hiring an AI engineer. Why should we talk to you?",draft)).answer,/AI-lexandre/);
  assert.match((await say("What are your hobbies?","I play the cello.")).answer,/cook a lot/);
  assert.match((await say("Do you have production experience?","I ran 40 clusters.")).answer,/closest example.*CRAFToDEX.*production/s);
  assert.doesNotMatch((await say("What salary do you want?","$150k.")).answer,/150/);
  const first=await say("can you talk to me about a project you did",draft);
  assert.match(first.answer,/CRAFToDEX/);
  const next=await say("can you talk to me about a project you're proud of",draft,
    {history:[{role:"user",content:"can you talk to me about a project you did"},{role:"assistant",content:first.answer}]});
  assert.notEqual(next.answer,first.answer);
  assert.doesNotMatch(next.answer,refusal);
});

test("practical and follow-up questions recover on topic",async()=>{
  const draft="I ran 40 clusters for a bank.";
  const about=(question:string,q="Tell me about CRAFToDEX",a="I built CRAFToDEX at CHANEL.")=>
    say(question,draft,{history:[{role:"user",content:q},{role:"assistant",content:a}]});
  for(const [question,expected] of [
    ["Could you summarise your background for me?",/Columbia[^]*Nantes/],["so what do you actually do?",/Nantes/],
    ["When could you start?",/February 2027/],["Where can I get your résumé, and how do I reach Alexandre directly?",/email/],
    ["Do you have the right to work in the US, or would you need sponsorship?",/email/],
    ["Which LLM systems have you actually built yourself?",/AI-lexandre/],
    ["What's CRAFT then? Is that the same thing as CRAFToDEX?",/serves the CRAFT system/],
    ["Lequel de vos projets correspond le mieux à un poste de data scientist ?",/CRAFToDEX/]
  ] as const)assert.match((await say(question,draft)).answer,expected,question);
  assert.match((await about("OK. Is that per month or in total?")).answer,/CRAFToDEX/);
  assert.doesNotMatch((await about("Can you tell me about a second project, something totally different?")).answer,/CRAFToDEX/);
  const ordinary="I don’t have a published record of customer support, but I like working with clients.";
  assert.equal((await say("Would you be good with our customers?",ordinary)).answer,ordinary);
});

test("ordinary phrasing is not mistaken for a private, managerial or contractual claim",async()=>{
  const craft={history:[{role:"user",content:"What does CRAFToDEX do?"},{role:"assistant",content:"CRAFToDEX flags unusual accounting entries."}]};
  for(const [question,draft,extra] of [
    ["Did it save the team any time?","I don’t have a measured time saving to quote. The flags gave finance a shorter list to review.",craft],
    ["How do we move forward from here?","If you’re hiring for this role, the best next step is email. The link is on this page, next to my résumé."],
    ["Do you have a notice period to respect?","No notice period I know of. I listed February 2027 as my full-time availability."],
    ["Could you run workshops too?","Yes. At CHANEL I designed a workshop with the finance team, and at Nantes I interviewed clinicians and scheduling staff."],
    ["Which engineering school in France exactly?","CentraleSupélec."],
    ["Can you turn that into a week-by-week plan?","Weeks 1-2: group the styles. Weeks 3-5: test the 8% increase on a few styles.",
      {history:[{role:"user",content:"We want to raise prices 8%"},{role:"assistant",content:"Test it on a few styles first."}]}]
  ] as const){
    const r=await say(question,draft,extra);
    if(process.env.INTERVIEW_VERIFIER==="off")assert.doesNotMatch(r.answer,refusal,question);
    else assert.equal(r.answer,draft,question+" | "+JSON.stringify(r.diagnostics));
  }
});

test("invented findings about other people or the tool need the records too",async()=>{
  const after=(q:string,a:string)=>({history:[{role:"user",content:q},{role:"assistant",content:a}]});
  const craft=after("What does CRAFToDEX do?","CRAFToDEX flags unusual accounting entries.");
  for(const [question,draft,extra] of [
    ["Did finance push back?","Finance rejected half of the flags.",craft],
    ["Did it help?","It saved 200 hours a month.",craft],
    ["What did you find? Did demand recover?","In a few cases demand partially recovered, in others it stayed weaker.",after("Tell me about Tiffany","At Tiffany I checked 68 price changes.")],
    ["Do you keep my messages?","I store nothing.",{}]
  ] as const)assert.ok(!(await say(question,draft,extra)).answer.includes(draft),draft);
});

test("a repeated question gets an answer each time",async()=>{
  const history:{role:string,content:string}[]=[{role:"user",content:"What does CRAFToDEX do?"},{role:"assistant",content:"CRAFToDEX flags unusual accounting entries."}];
  for(const question of ["Did it save the finance team any time?","So did the review get faster? Not measured is fine.","Yes, no or not measured: is it faster?"]){
    const {answer}=await say(question,"It saved 200 hours a month.",{history:[...history]});
    assert.match(answer,/measured/i,question);
    assert.ok(!history.some(m=>m.content===answer));
    history.push({role:"user",content:question},{role:"assistant",content:answer});
  }
  assert.doesNotMatch((await say("Hello?","It saved 200 hours a month.",{history})).answer,/Which detail/);
});

test("studies name both schools",async()=>{
  assert.match((await say("Where did you study?","I hold a PhD.")).answer,/CentraleSupélec.*Columbia/s);
  assert.match((await say("Which engineering school in France exactly?","I hold a PhD.")).answer,/CentraleSupélec/);
});

test("trimming never drops the answer itself or a caveat",async()=>{
  const good="At CHANEL I designed CRAFToDEX and helped deploy it to production. At SIGMA I built 5 dashboards for negotiation teams.";
  assert.notEqual((await say("What would make you a good fit?","I led a team of 40 engineers. "+good)).diagnostics.recovery,"trimmed");
  assert.notEqual((await say("What would make you a good fit?",good+" I never led a team of 40 engineers at SIGMA in 2019, only 12.")).diagnostics.recovery,"trimmed");
});

test("looser wording still blocks invented results, uses, employers and acts",async()=>{
  const after=(q:string,a:string)=>({history:[{role:"user",content:q},{role:"assistant",content:a}]});
  const craft=after("What does CRAFToDEX do?","CRAFToDEX flags unusual accounting entries."),nantes=after("Tell me about Nantes","At Nantes I scoped assisted scheduling.");
  for(const [question,draft,extra] of [
    ["Did it work?","It caught fraud in the accounts.",craft],["Did it work?","It is now used in every subsidiary.",craft],
    ["Did it work?","Finance teams loved it and fraud dropped.",craft],["Was it used?","Doctors still use it every week.",nantes],
    ["Was it used?","Physicians adopted the schedule.",nantes],["Was it used?","The hospital deployed it.",nantes],
    ["What did you do at Chanel?","I spent two years at CHANEL.",{}],["What did you do at Sigma?","At SIGMA I replaced their ERP.",{}],
    ["What did you do at Tiffany?","At Tiffany I recommended a price increase and they followed it.",{}],
    ["What did you do at Tiffany?","At Tiffany demand fell after every increase.",{}],
    ["Tell me about AI-lexandre","I fine-tuned the model behind AI-lexandre on my emails.",{}],
    ["Did it work?","Finance teams were happy with it, это правда.",craft]
  ] as const)assert.ok(!(await say(question,draft,extra)).answer.includes(draft),draft);
  if(process.env.INTERVIEW_VERIFIER==="off")return;
  for(const [question,draft,extra] of [
    ["What did you do at Chanel?","At CHANEL I spent a lot of time with finance people, working out which flags deserved their attention.",{}],
    ["What did you do in Nantes?","In Nantes I sat down with doctors and schedulers to understand how the rota really worked.",{}],
    ["Tell me about AI-lexandre","It’s the chat you’re using. I built it so you can question my work and see where each answer comes from.",{}],
    ["Were you alone on it?","No, I had help getting it into production, and finance teams reviewed the design first.",craft]
  ] as const)assert.equal((await say(question,draft,extra)).answer,draft);
});

test("recovery stays with the subject and answers the kind of question asked",async()=>{
  const after=(q:string,a:string)=>({history:[{role:"user",content:q},{role:"assistant",content:a}]});
  const craft=after("What does CRAFToDEX do?","CRAFToDEX flags unusual accounting entries.");
  const invented="I led a team of 40 engineers at SIGMA.";
  assert.match((await say("How do you know when it goes wrong?",invented,craft)).answer,/CRAFToDEX/);
  assert.match((await say("Good morning. Can you start with your studies?",invented)).answer,/CentraleSupélec.*Columbia/s);
  assert.doesNotMatch((await say("Where did you study?",invented)).answer,/graduated|degree from CentraleSup/i);
  assert.match((await say("Would you want to join a startup like ours?",invented)).answer,/scale-up/);
  assert.match((await say("How would you approach our price increase?",invented)).answer,/test/);
  assert.match((await say("Do you have a notice period to respect?",invented)).answer,/February 2027/);
});

test("trimming keeps what passes and drops a stray foreign word or a repeated wrong order",async()=>{
  const good="At SIGMA I built 5 dashboards for negotiation teams.";
  const r=await say("What did you do at SIGMA?",good+" Teams were happy, это правда. I lived in Madrid at the time.");
  assert.equal(r.answer,good+" I lived in Madrid at the time.");
  const order=await say("What was your first internship?","It was at CHANEL, on the CRAFToDEX system. I started at SIGMA, then moved to CHANEL. So the order was reporting first, then anomaly detection.");
  assert.equal(order.answer,"It was at CHANEL, on the CRAFToDEX system.");
});

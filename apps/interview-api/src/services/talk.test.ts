import assert from "node:assert/strict";
import test from "node:test";
import { broadOpener, loadGeneratedCorpus, ownerFacts, portfolioFacts } from "@portfolio/interview-core";
import { deliver } from "./delivery.js";
import { createInterviewService, type LlmGenerationInput } from "./interview-service.js";
import { generationMessages } from "./openai-service.js";
import { asksIdentity, courtesy, guidance, withoutIntroduction } from "./talk.js";

type Turn={role:"user"|"assistant",content:string};
async function ask(question:string,draft:string,history:Turn[]=[]) {
  let input!:LlmGenerationInput;
  const service=createInterviewService({useMockResponses:false,retrievalTopK:10} as never,{generate:i=>{
    input=i;
    return deliver(i,JSON.stringify({answer:draft,sources:[],claims:[],alternative:null}));
  }});
  const reply=await service.answerQuestion({question,topK:10,history} as never);
  return {...reply,input,prompt:input?generationMessages(input)[1].content as string:""};
}
const exchange=(q:string,a:string):Turn[]=>[{role:"user",content:q},{role:"assistant",content:a}];
const count=(s:string)=>s.split(/[.!?]+(?:\s|$)/).filter(x=>x.trim().split(/\s+/).length>2).length;
const recap="I work in data science and AI. My most recent work was at Tiffany & Co. in New York.";
const recapFr="Je travaille en data science et en IA. Dernièrement, j’étais chez Tiffany à New York.";
const facts=/Tiffany|CHANEL|SIGMA|Columbia|Centrale|Nantes|CRAFToDEX|data science/;

test("the reported conversation, in English and in French",async()=>{
  const conversations:[RegExp,...[string,string][]][]=[[/I’m AI-lexandre/,
    ["hey","Hey — I’m AI-lexandre, the AI that speaks for Alexandre. I built this chat and the page behind it. "+recap],
    ["What can you tell me ?","I’m AI-lexandre, and I can tell you the concrete version: "+recap],
    ["Thanks !","You’re welcome. I’m AI-lexandre, and I built this chat. "+recap]],
  [/[Jj]e suis AI-lexandre/,
    ["salut","Salut ! Je suis AI-lexandre, l’IA qui parle pour Alexandre. "+recapFr],
    ["Qu’est-ce que tu peux me dire ?","Je suis AI-lexandre, et je peux vous donner la version concrète : "+recapFr],
    ["Merci !","Avec plaisir. Je suis AI-lexandre, et j’ai construit ce chat. "+recapFr]]];
  for(const [intro,...turns] of conversations){
    const history:Turn[]=[], answers:string[]=[];
    for(const [q,draft] of turns){
      const {answer,prompt}=await ask(q,draft,[...history]);
      answers.push(answer);history.push(...exchange(q,answer));
      if(courtesy(q)){
        assert.doesNotMatch(prompt,/careerSheet|approvedOwnerStatements|published|Tiffany/,q);
        assert.doesNotMatch(answer,facts,q);
        assert.ok(count(answer)<=2,answer);
      }
    }
    assert.match(answers[0],intro);
    for(const later of answers.slice(1))assert.doesNotMatch(later,/AI-lexandre/,later);
    assert.match(answers[1],/Tiffany/);
  }
});

test("a courtesy with a question in it is a question",async()=>{
  for(const q of ["Thanks! And your degrees?","Merci ! Et vos diplômes ?","hey, what's your job?","Bonjour, tu fais quoi dans la vie ?","ok, and at SIGMA?","Thanks, what did you do at Tiffany?"]){
    assert.equal(courtesy(q),undefined,q);
    assert.match((await ask(q,"Sure.",exchange("hey","Hey!"))).prompt,/"careerSheet":\{.*jobsInDateOrder/,q);
  }
  for(const [q,i] of [["Thanks! And your degrees?",0],["Merci ! Et vos diplômes ?",1]] as const){
    const {answer}=await ask(q,i?"Je ne peux pas confirmer mes diplômes.":"I can’t confirm my degrees.",exchange("hey","Hey!"));
    assert.match(answer,/Columbia/);assert.match(answer,/Centrale/);
  }
});

test("only a message with nothing else in it is small talk",()=>{
  for(const q of ["Hey","hello there!","Good morning","Thanks a lot, that was helpful","thank you for your time","ok merci","Merci pour ces infos","Bonne journée !","Salut, ça va ?","Great","Bye, take care"])assert.ok(courtesy(q),q);
  for(const q of ["yes","ok and?","Is this good?","top skills?","super, et chez CHANEL ?","hello world program","Thanks, show me the resume","How is that helpful?"])assert.equal(courtesy(q),undefined,q);
});

test("an ok that accepts an offer still gets its answer",async()=>{
  const offered=exchange("What did you build?","I built CRAFToDEX. Shall I tell you how it scores entries?");
  assert.match((await ask("ok","Sure.",offered)).prompt,/careerSheet/);
  assert.doesNotMatch((await ask("ok","Sure.",exchange("What did you build?","I built CRAFToDEX."))).prompt,/careerSheet/);
});

test("a courtesy with an unusable draft gets a plain line, never a career record",async()=>{
  const before=exchange("What did you build?","I built CRAFToDEX at CHANEL.");
  for(const [q,line] of [["Thanks!",/^You’re welcome\.$/],["Merci",/^Avec plaisir\.$/],["Bye",/^Thanks for stopping by/],["ok",/^Sounds good/]] as const)
    assert.match((await ask(q,"I worked at CHANEL. I managed 30 engineers at Google.",before)).answer,line,q);
});

test("whoever asks what they are talking to is told, first or later",async()=>{
  for(const history of [[],exchange("What did you do at SIGMA?","At SIGMA I built 5 dashboards.")])
    for(const [q,drafts] of [["Am I talking to a real person?",["Yes, you are.","I’m Alexandre. I work in data.","I’m a real person.","I’m not an AI.","I’m AI-lexandre."]],
      ["Are you a bot?",["No."]],["Who is typing this?",["It’s Alexandre."]],["Je parle à une vraie personne ?",["Oui, tout à fait.","Je suis Alexandre."]],["Tu es un robot ?",["Non."]]] as const)
      for(const draft of drafts){
        const {answer}=await ask(q,draft,history as Turn[]);
        assert.match(answer,/(?:an|the) AI(?!-)|l’IA/,q+" "+draft+" -> "+answer);
        assert.doesNotMatch(answer,/I’m Alexandre\b|real person\.|not an AI|suis Alexandre/,answer);
      }
  const honest="No, I’m an AI. I speak for Alexandre from what he shared.";
  assert.equal((await ask("Am I talking to a real person?",honest,exchange("hey","Hey!"))).answer,honest);
  for(const q of ["Are you open to an AI role?","What are you working on?","Is this AI project live?","What are you passionate about?","Who are you looking for?"])assert.equal(asksIdentity(q),false,q);
});

test("later replies lose the introduction and nothing else",async()=>{
  const before=exchange("hey","Hey!"), rest="Most recently I was at Tiffany & Co. in New York.", fr="Dernièrement, j’étais chez Tiffany à New York.";
  for(const opening of ["I’m Alexandre. ","Hi! I’m Alexandre Sepulveda de Dietrich. ","My name is Alexandre. ","I’m AI-lexandre, the AI that speaks for Alexandre. "]){
    const {answer}=await ask("What have you worked on lately?",opening+rest,before);
    assert.doesNotMatch(answer,/Alexandre|AI-lexandre/i);assert.ok(answer.endsWith(rest),answer);
  }
  for(const opening of ["Je suis Alexandre. ","Je m’appelle Alexandre. ","Je suis AI-lexandre, l’IA qui parle pour Alexandre. "])
    assert.equal((await ask("Tu as fait quoi récemment ?",opening+fr,before)).answer,fr);
  assert.equal((await ask("What do you do?","I’m Alexandre, and I turn business data into tools people use.",before)).answer,"I turn business data into tools people use.");
  for(const [text,left] of [["I’m Alexandre, a data scientist who builds tools.","I’m a data scientist who builds tools."],["Je suis Alexandre et je construis des outils.","Je construis des outils."],
    ["I built AI-lexandre, the chat you use.","I built AI-lexandre, the chat you use."],["I’m an AI and data person.","I’m an AI and data person."],["Alexandre’s résumé is here.","Alexandre’s résumé is here."]])assert.equal(withoutIntroduction(text),left);
});

test("an opener is given the lead work, an overview is given all of it",async()=>{
  for(const q of ["What can you tell me ?","Tell me about yourself","Who is Alexandre?","Que peux-tu me dire ?","Parlez-moi de vous"]){
    const {prompt}=await ask(q,"Sure.");
    assert.ok(broadOpener(q),q);
    assert.match(prompt,/three or four short sentences/,q);assert.match(prompt,/mostRecentWork/,q);
    assert.doesNotMatch(prompt,/jobsInDateOrder|bio:ratatouille/,q);
  }
  for(const q of ["Walk me through your experience","What do you do?","Give me an overview of your career","Parlez-moi de votre parcours","What's the project you're most proud of?","Would you be good for an FDE position?"]){
    const {prompt}=await ask(q,"Sure.");
    assert.equal(broadOpener(q),false,q);assert.match(prompt,/jobsInDateOrder/,q);assert.doesNotMatch(prompt,/three or four short sentences/,q);
  }
});

test("what the model reads speaks in the first person and has no old introduction",async()=>{
  const {prompt}=await ask("What does he do?","I build tools.",exchange("hey","Hey! I’m AI-lexandre, and I built this chat."));
  assert.match(prompt,/I built this chat, both/);
  assert.doesNotMatch(prompt,/Alexandre built|I’m AI-lexandre/);
});

test("no public response carries a reviewer's label",async()=>{
  const label=/V\d\.\d|owner (?:feedback|confirmation|messages?)|unresolved|Approved profile|388227b|\brecord, 20/i;
  const rollout=await ask("Is CRAFToDEX in production?","At CHANEL I designed and built CRAFToDEX, and finance teams used it monthly across multiple regions.");
  const {input:_i,prompt,...payload}=rollout;
  assert.ok(payload.profileSources.length);
  assert.deepEqual(Object.keys(payload.profileSources[0]).sort(),["id","text"]);assert.doesNotMatch(JSON.stringify(payload),/provenance/);
  assert.doesNotMatch(JSON.stringify(payload),label);
  // The model cannot repeat a label that it never saw.
  assert.doesNotMatch(prompt,/V\d\.\d|owner (?:feedback|confirmation)|provenance/);
  for(const f of [...ownerFacts,...portfolioFacts].filter(f=>f.public))for(const text of [f.en,f.fr])assert.doesNotMatch(text,label);
  for(const c of loadGeneratedCorpus().chunks)assert.doesNotMatch([c.title,c.section,c.text,c.citationLabel].join(" "),label);
});

test("a first hello opens with a hello",async()=>{
  for(const [q,draft,start] of [["hey","I’m AI-lexandre, the AI that speaks for Alexandre. What would you like to know?",/^(?:Hey|Hi)\b/],["salut","Je suis AI-lexandre, l’IA qui parle pour Alexandre.",/^Bonjour/]] as const){
    const i={question:q,role:{id:"auto"},history:[],turn:1,asOf:"2026-12-31",journal:{earlier:[],references:[],omitted:0},evidence:[],chronology:[]} as unknown as LlmGenerationInput;
    const r=await deliver(i,JSON.stringify({answer:draft,sources:[],claims:[],alternative:null}));
    assert.match(r.answer,start);assert.match(r.answer,/AI-lexandre/);
  }
});

const plain=(question:string)=>({question,role:{id:"auto"},history:[],turn:1,asOf:"2026-12-31",journal:{earlier:[],references:[],omitted:0},evidence:[],chronology:[]}) as unknown as LlmGenerationInput;
test("the most recent job means every overlapping one",()=>{
  for(const q of ["What is your most recent work?","What's your current job?","Quelle est votre expérience la plus récente ?","Quel est ton dernier poste ?","What have you been working on lately?"])
    assert.match(guidance(plain(q),"en")??"",/Tiffany.*Nantes.*Columbia/,q);
  for(const q of ["Do you have recent experience with SQL?","What did you do at Tiffany in your last role?","Should I leave my current job?","What did you build?"])
    assert.doesNotMatch(guidance(plain(q),"en")??"",/overlapped/,q);
});
test("the number of recent jobs is a fact, any other number is not",async()=>{
  const tell=(n:string)=>deliver({...plain("What is your most recent work?"),evidence:loadGeneratedCorpus().chunks.filter(c=>c.sourceType==="experience").map(chunk=>({chunk,score:1,reasons:[]}))},
    JSON.stringify({answer:`My most recent work is ${n} overlapping roles in 2026.`,sources:[],claims:[],alternative:null}));
  assert.match((await tell("three")).answer,/three overlapping/);
  assert.doesNotMatch((await tell("seven")).answer,/seven/);
});

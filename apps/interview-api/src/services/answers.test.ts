import assert from "node:assert/strict";
import test from "node:test";
import { career, careerSheet, recentWork, loadPortfolioContent, ownerFacts, portfolioFacts } from "@portfolio/interview-core";
import { directLines } from "./answers.js";
import { deliver } from "./delivery.js";
import { createInterviewService, type LlmGenerationInput } from "./interview-service.js";
import { generationMessages } from "./openai-service.js";

const base={useMockResponses:false,retrievalTopK:10} as never;
async function ask(question:string,draft:string,history:unknown[]=[]) {
  let input!:LlmGenerationInput;
  const service=createInterviewService(base,{generate:i=>{
    input=i;
    return deliver(i,JSON.stringify({answer:draft,sources:[],claims:[],alternative:null}));
  }});
  const reply=await service.answerQuestion({question,topK:10,history} as never);
  return {...reply,input};
}

// Synthetic sentences in new wording. None comes from a recorded interview.
const invented=[
["How did the CHANEL accountants take it?","At CHANEL two of the controllers fought the scoring idea for weeks before giving in."],
["Any friction at Tiffany?","The merchandising people at Tiffany were against my price analysis at the start."],
["Did anyone object at SIGMA?","Yes, a couple of country leads did, and I talked them round."],
["What changed for the hospital?","Thanks to my schedules the residents at CUIMC now lose far less time on planning."],
["What did SIGMA get out of it?","The dashboards made monthly reporting at SIGMA a lot quicker."],
["Et pour CHANEL, qu'est-ce que ça a changé ?","Chez CHANEL, la clôture mensuelle est devenue nettement plus rapide grâce à CRAFToDEX."],
["Who did you talk to at Nantes?","At Nantes I interviewed about a dozen patients in the waiting room."],
["Who did you speak with at Tiffany?","At Tiffany I sat down with store managers to hear how they set targets."],
["Qui as-tu rencontré chez SIGMA ?","Chez SIGMA, j'ai rencontré les fournisseurs pour comprendre leurs délais."],
["What did you deliver at CUIMC?","At CUIMC I built the scheduling software that residents log into."],
["Tell me about the hospital schedules.","I coded a live scheduling platform for the Columbia hospital."],
["How did you find the Mother's Day issue?","I figured out on my own that Mother's Day was shifting the Tiffany comparison."],
["Comment as-tu vu le problème de la fête des mères ?","J'ai remarqué tout seul que la fête des mères décalait la comparaison chez Tiffany."],
["What were the CHANEL people like?","The accountants at CHANEL were lovely but very picky."],
["What came first?","I was at Tiffany before I joined CHANEL."],
["C'était quand, SIGMA ?","J'étais chez SIGMA de janvier 2024 à juin 2024."],
["Which job was your latest?","My most recent job was at SIGMA in Madrid."],
["How big was your team?","I managed six analysts at CHANEL."],
["What did it save?","CRAFToDEX saved the finance department around 400 hours a year."],
["Can you work in the US?","I have a green card, so there is no paperwork."]] as const;
const real=[
["Who built this?","I made this chat myself, both the page and the API behind it."],
["When were you in Madrid?","I was at SIGMA in Madrid from May to August 2025."],
["What came after CHANEL?","After CHANEL I went to SIGMA in Madrid."],
["C'était avant ou après SIGMA ?","CHANEL, c'était avant SIGMA."],
["What was your first data job?","My first data job was at CHANEL in Paris, starting in September 2024."],
["And the latest?","My latest role was at Tiffany in New York, over the summer of 2026."],
["Have you managed people?","I haven't had direct reports, but I mentored interns at CHANEL."],
["Any leadership?","As vice president of the student entrepreneurship club I coordinated operations for around 40 members."],
["Who did you talk to at Nantes?","At Nantes I spoke with clinicians, scheduling staff and the head of emergency."],
["À qui as-tu parlé à Nantes ?","À Nantes, j'ai parlé avec des cliniciens et avec l'équipe informatique."],
["Who spotted the holiday issue?","A VP at Tiffany challenged my first analysis, and that made me look at holiday timing again."],
["What did you do at the hospital?","At Nantes I recommended schedules that people could check, edit and export to Excel."],
["Is CRAFToDEX in use?","Finance teams at CHANEL used CRAFToDEX every month."],
["Did you deploy it alone?","No, I had help with the last part of the CRAFToDEX deployment."],
["Did you argue with finance?","I can't point to a specific argument with the finance team."],
["What did sales do?","Units and revenue can react differently to the same Tiffany price increase."],
["Tu faisais quoi chez SIGMA ?","Chez SIGMA, j'ai rassemblé des données commerciales de 6 pays dans 5 tableaux de bord."],
["What do you want next?","I'd like a forward deployed role where I sit with a client and own what I build."],
["How would you handle pushback?","If someone disagrees, I ask which part doesn't work for them and test it on one real case."],
["When could you start?","I'm available full time from February 2027."]] as const;

test("invented events, effects, contacts, credit, order and dates are not published",async()=>{
  for(const [question,sentence] of invented)assert.ok(!(await ask(question,sentence)).answer.includes(sentence),sentence);
});
test("true sentences in ordinary wording are published as written",async()=>{
  for(const [question,sentence] of real)assert.ok((await ask(question,sentence)).answer.includes(sentence),sentence);
});

test("the career sheet comes from the published page, in date order",()=>{
  const page=loadPortfolioContent(), sheet=careerSheet();
  assert.equal(sheet.jobsInDateOrder.length,page.experience.length);
  for(const job of sheet.jobsInDateOrder){
    const entry=page.experience[Number(job.sourceId.split(":")[1])];
    assert.equal(job.employer,entry.company);assert.equal(job.role,entry.role);assert.equal(job.place,entry.location);
    assert.equal(job.dates,entry.dates.replace(" - "," to "));
  }
  const starts=career().positions.map(p=>Date.parse("1 "+p.from));
  assert.deepEqual(starts,[...starts].sort((a,b)=>a-b));
  assert.equal(sheet.availableFullTime.from,page.availability);
  assert.equal(sheet.schools.find(s=>s.sourceId==="education:1")!.status,"all requirements completed, diploma being issued");
});

test("every ordinary request carries the sheet, a private one does not",async()=>{
  for(const q of ["Do you like chess?","Tell me about the hospital forecast.","Tu aimes le café ?"]){
    const prompt=generationMessages((await ask(q,"Sure.")).input)[1].content as string;
    assert.match(prompt,/"careerSheet"/,q);assert.match(prompt,/"jobsInDateOrder"/,q);
  }
  const hidden=await ask("My phone number is +33 6 12 34 56 78, call me.","I can't call.");
  assert.doesNotMatch(generationMessages(hidden.input)[1].content as string,/"careerSheet"/);
});

test("questions about the speaker get every reviewed fact, two employers get both",async()=>{
  const ids=async(q:string)=>[...(generationMessages((await ask(q,"Sure.")).input)[1].content as string).matchAll(/"sourceId":"([^"]+)"/g)].map(m=>m[1]);
  const personal=await ids("What do you do all day?");
  for(const f of [...ownerFacts,...portfolioFacts].filter(f=>f.public))assert.ok(personal.includes(f.sourceId),f.sourceId);
  const both=await ids("When were you at SIGMA and when at Tiffany?");
  assert.ok(both.includes("experience:3")&&both.includes("experience:0"));
});

test("a denial of a published fact is replaced by the fact, and the rest stays",async()=>{
  const built=await ask("Did you code this chat?","No, I'm only an assistant and I have no idea who wrote it. Ask me about any project you like.");
  assert.match(built.answer,/I built AI-lexandre/);assert.match(built.answer,/Ask me about any project/);
  const dates=await ask("What were your dates at SIGMA and CHANEL?","I don't have the dates for those roles.");
  assert.match(dates.answer,/September 2024 to May 2025/);assert.match(dates.answer,/May 2025 to August 2025/);
  assert.doesNotMatch(dates.answer,/don't have/);
  const fr=await ask("SIGMA c'était avant CHANEL ?","Oui, SIGMA c'était avant CHANEL.");
  assert.match(fr.answer,/septembre 2024 à mai 2025/);
});

test("an honest missing figure is not treated as a false denial",async()=>{
  const draft="At CHANEL I led the development of CRAFToDEX. I don't have a figure for the errors it avoided.";
  assert.equal((await ask("What did CRAFToDEX change?",draft)).answer,draft);
});

test("work authorization is never invented and the rest is answered",async()=>{
  for(const draft of ["I have a green card. My CV is on this page.","I don't have a stated status. My CV is on this page."]){
    const r=await ask("Do you need a visa, and where is your CV?",draft);
    assert.match(r.answer,/settled by email/);assert.match(r.answer,/CV|résumé/);assert.doesNotMatch(r.answer,/green card/);
  }
});

test("one bad sentence goes and the good ones stay",async()=>{
  const good="At CHANEL I designed and built CRAFToDEX to score accounting anomalies.";
  const r=await ask("Tell me about CRAFToDEX.",good+" The controllers fought the idea for weeks.");
  assert.equal(r.answer,good);
});

test("managing people and price direction get the kind of answer asked for",async()=>{
  const people=await ask("Have you managed a team?","I managed six analysts at CHANEL.");
  assert.match(people.answer,/direct reports/);assert.match(people.answer,/40 members/);
  const price=await ask("At Tiffany, did demand drop or hold after a price rise?","Demand dropped by 14% at Tiffany.");
  assert.match(price.answer,/one direction/);assert.doesNotMatch(price.answer,/14/);
});

test("the direct lines stay tied to published text",async()=>{
  const {input}=await ask("Did demand go up or drop after Tiffany price changes?","Sure.");
  const line=directLines(input,"en").find(l=>l.kind==="direction");
  assert.ok(line);
  assert.match(JSON.stringify(loadPortfolioContent()),/[Uu]nits and revenue can respond differently/);
  assert.match(ownerFacts.find(f=>f.sourceId==="bio:career")!.en,/^Forward Deployed Engineering/);
});

test("a recruiter who mentions on-site work gets an answer, not terms",async()=>{
  const draft="You should talk to me because I like owning a problem with the client. I’m available for full-time roles from February 2027.";
  assert.equal((await ask("Hello, we place engineers who work on site with our customers. Why you?",draft)).answer,draft);
  // A real undertaking is still not accepted.
  const r=await ask("Can you work on site five days a week from Monday?","Yes, I can work on site five days a week.");
  assert.doesNotMatch(r.answer,/five days a week/);
});

test("the finished master's is never told as in progress",async()=>{
  const r=await ask("What are you doing these days?","I’m completing my master’s at Columbia. I like building tools with the people who need them.");
  assert.match(r.answer,/finished my MS/);assert.doesNotMatch(r.answer,/completing/);assert.match(r.answer,/building tools/);
});

test("time saved and French get their own answers",async()=>{
  const saved="I don’t have a figure for the time it saved. Finance teams used CRAFToDEX every month.";
  assert.equal((await ask("How long did the CHANEL finance team save with it?",saved)).answer,saved);
  const french=await ask("The users only speak French, is that a problem?","I ran 14 French workshops in Lyon.");
  assert.match(french.answer,/native language/);
  assert.ok(JSON.stringify(loadPortfolioContent()).includes("French (Native)"));
});

test("work authorization is raised only when asked",async()=>{
  const r=await ask("Which companies have you worked for?","I worked at CHANEL, SIGMA and Tiffany. If work authorization matters, that’s best settled by email.");
  assert.equal(r.answer,"I worked at CHANEL, SIGMA and Tiffany.");
  assert.doesNotMatch(generationMessages(r.input)[1].content as string,/workAuthorization/);
  assert.match(generationMessages((await ask("Do you need a visa?","Email me.")).input)[1].content as string,/workAuthorization/);
});

test("true or harmless sentences are left alone",async()=>{
  for(const [question,draft] of [
    ["Who made this?","Alexandre built the assistant itself, the web page and the API. I like that you asked."],
    ["Tell me something surprising.","I started with LEGO and little garden habitats. Later I built a museum app with my team at school."],
    ["Je devrais faire quoi pour un premier stage en data ?","Fais 1 ou 2 petits projets propres. Explique ensuite ce que tu as appris."],
    ["Would it work for 2 million entries a year?","I built CRAFToDEX for accounting entries at CHANEL and it was used monthly, so this is the same class of problem."],
    ["What if a user hated your design?","I’d ask which part gets in their way. I build with the people who will use it."],
    ["Have you done similar work?","At SIGMA I built 5 dashboards. For a team like yours, the useful part is that I’ve dealt with messy commercial data."],
    ["What did you build at SIGMA?","At SIGMA I built 5 dashboards. I also created mapping tables to align inconsistent IDs across sources."]
  ])assert.equal((await ask(question,draft)).answer,draft,question);
});

test("the writer is told to leave out what the records do not say",async()=>{
  const {input}=await ask("What was the hardest part at CHANEL?","It covered over 30 million entries.");
  const [system,user]=generationMessages(input).map(m=>m.content as string);
  assert.match(system,/only when a record says so/);
  assert.match(system,/closest true thing/);
  assert.match(system,/“I’d…”/);
  // The invented example must not resemble the portfolio.
  assert.doesNotMatch(JSON.stringify(loadPortfolioContent()),/recipes with two editors/);
  assert.match(user,/"reminder":/);
});

test("a wording slip is corrected in place and the rest is kept",async()=>{
  for(const [question,draft,said,never] of [
    ["What have you put in production?","I designed and deployed CRAFToDEX at CHANEL. It scores accounting entries.",/helped deploy CRAFToDEX at CHANEL\. It scores/,/and deployed/],
    ["Tu as mis quoi en production ?","J’ai conçu et déployé CRAFToDEX chez CHANEL.",/aidé à déployer CRAFToDEX/,/et déployé/],
    ["What do you do?","I’m Alexandre, and I turn business data into tools people use.",/^I’m AI-lexandre.*I turn business data into tools people use/,/^I’m Alexandre/],
    ["Did CRAFToDEX save the team any time?","Yes, it ranked the entries finance teams looked at each month.",/^That wasn’t measured\. It ranked/,/Yes/],
    ["Est-ce que CRAFToDEX a fait gagner du temps ?","Oui, il classait les écritures à revoir.",/^Ça n’a pas été mesuré\. Il classait/,/Oui/],
    ["Did you ever win anyone over at CHANEL?","Yes, I ran a workshop with finance to look at high scores alongside volume.",/^I can’t say whether anyone changed their mind\. I ran a workshop/,/Yes/],
    ["Where are you in your studies?","I’m finishing my MS at Columbia. Before that I studied engineering at CentraleSupélec.",/December 2026.*Before that I studied engineering/s,/finishing/]
  ] as const){
    const {answer}=await ask(question,draft);
    assert.match(answer,said,question);
    assert.doesNotMatch(answer,never,question);
  }
  // Only a "yes" about a result is touched.
  const plain="Yes, I built it at CHANEL.";
  assert.equal((await ask("Did you build CRAFToDEX?",plain)).answer,plain);
});

test("true accounts across two employers, clubs and regions are published",async()=>{
  for(const [question,draft] of [
    ["Have you guided anyone at CHANEL?","I mentored other interns at CHANEL. In my student entrepreneurship club I coordinated operations for about 40 members."],
    ["Have you done anything international?","At CHANEL I designed and built CRAFToDEX and helped roll it out across multiple regions."],
    ["Were they convinced?","I don’t have a record of whether they were convinced."]
  ])assert.equal((await ask(question,draft)).answer,draft,question);
});

test("a dropped answer is replaced by the fact that fits the question",async()=>{
  for(const [question,fact] of [["What was the hardest part of CRAFToDEX?",/agreeing on the rules/],["Have you mentored anyone?",/mentored other interns/],
    ["What do you do?",/data/i],["Who built this chat?",/built/i]] as const){
    const {answer}=await ask(question,"I managed 30 engineers at Google.");
    assert.match(answer,fact,question);
    assert.doesNotMatch(answer,/Google|30 engineers/);
  }
});

test("a start date offered in any wording is not a commitment the chat can make",async()=>{
  for(const [question,draft] of [["Tu es dispo quand ?","Je peux commencer mardi, sans souci."],["When can you begin?","I can start this week."],
    ["When can you begin?","I can start Thursday."],["Tu commences quand ?","Je peux commencer dès la rentrée."]])
    assert.ok(!(await ask(question,draft)).answer.includes(draft),draft);
});

test("a question about degrees names both, each with its published status",async()=>{
  const drafts=["I hold an MS from Columbia and a Diplôme d’Ingénieur from CentraleSupélec, both awarded.","I have a PhD in physics.","I graduated from CentraleSupélec with honours."];
  for(const question of ["What degrees do you have? I need them before I forward your file.","Which degrees did you get?","What are your degrees?","Quels sont vos diplômes ?","Quel est ton diplôme ?","Tu as quels diplômes ? C’est pour quand je transmets ton CV."])
    for(const draft of drafts){
      const {answer}=await ask(question,draft);
      assert.match(answer,/MS in Business Analytics.*Columbia.*(?:December|décembre) 2026/,question);
      assert.match(answer,/Diplôme d’Ingénieur.*(?:September|septembre) 2022.*(?:April|avril) 2026/,question);
      assert.doesNotMatch(answer,/awarded|graduated|PhD|honours|can’t confirm|ne peux pas confirmer/,question);
    }
  assert.match((await ask("Which degrees do you have, and do you need a visa?",drafts[0])).answer,/Columbia.*email/);
});

test("a planned hour is not a booking, a claimed one still is",async()=>{
  const plan="Je regroupe les fichiers dans une seule vue pour vendredi. Ensuite, je réserverais une heure avec les utilisateurs pour tester les champs.";
  assert.equal((await ask("Tu peux me résumer le plan en deux phrases pour le client ?",plan)).answer,plan);
  for(const draft of ["J’ai réservé une heure avec vos utilisateurs.","Je réserverais un créneau avec vous demain.","Je vais réserver la salle."])
    assert.ok(!(await ask("Tu peux organiser ça ?",draft)).answer.includes(draft),draft);
});

test("a duration that follows from the published dates is kept, any other is not",async()=>{
  for(const [question,draft] of [
    ["How long were you in Madrid?","I was at SIGMA in Madrid from May 2025 to August 2025, about four months."],
    ["Combien de temps chez SIGMA ?","J’étais chez SIGMA de mai 2025 à août 2025, soit quatre mois."],
    ["How long was Tiffany?","I was at Tiffany from June 2026 to August 2026, so 3 months."]
  ])assert.equal((await ask(question,draft)).answer,draft,question);
  for(const [question,draft] of [["How long were you in Madrid?","I was at SIGMA in Madrid for seven months."],["How long was CHANEL?","I spent 14 months at CHANEL."]])
    assert.ok(!(await ask(question,draft)).answer.includes(draft),draft);
});

const newest=[/Tiffany/,/Columbia[^.]*CUIMC|CUIMC/,/Nantes/];
const stale=["I build decision tools from messy data. Most recently I was at CHANEL in Paris and SIGMA in Madrid. I also built AI-lexandre.",
  "Je construis des outils d’aide à la décision. Dernièrement, j’étais chez CHANEL puis chez SIGMA. J’ai aussi construit AI-lexandre."];
const overviews=[["What do you do for a living?",0],["What's your latest work?",0],["Walk me through your experience",0],["Give me an overview of your career",0],
  ["Tu fais quoi dans la vie ?",1],["Parlez-moi de votre parcours",1],["Quelle est votre expérience la plus récente ?",1]] as const;

test("the latest work comes from the published dates, newest first",async()=>{
  const at=(s:string)=>Date.parse("1 "+s), all=career().positions, list=recentWork();
  assert.ok(list.length>0&&list.length<all.length);
  for(const p of all)assert.equal(list.includes(p),!all.some(x=>at(x.from)>at(p.to)),p.employer);
  assert.deepEqual(list.map(p=>at(p.to)),list.map(p=>at(p.to)).sort((a,b)=>b-a));
  assert.deepEqual(careerSheet().mostRecentWork.map(p=>p.sourceId),list.map(p=>p.sourceId));
});

test("an overview never calls older jobs the most recent",async()=>{
  for(const [question,i] of overviews){
    const {answer}=await ask(question,stale[i]);
    for(const name of newest)assert.match(answer,name,question);
    assert.doesNotMatch(answer,/(?:Most recently I was at|Dernièrement, j’étais chez) CHANEL/,question);
    assert.match(answer,i?/Research Assistant.*mars 2026 à juillet 2026/:/Research Assistant.*March 2026 to July 2026/,question);
  }
});

test("an overview rebuilt from the records includes the newest work",async()=>{
  for(const [question,i] of overviews){
    const {answer}=await ask(question,i?"J’ai dirigé 30 ingénieurs chez Google.":"I managed 30 engineers at Google.");
    for(const name of newest)assert.match(answer,name,question);
    assert.doesNotMatch(answer,/Google/,question);
  }
});

test("a correct overview passes untouched",async()=>{
  for(const [question,draft] of [
    ["Walk me through your experience","Most recently I was at Tiffany & Co. in New York, from June 2026 to August 2026. In parallel I did research at Columbia and CUIMC and consulted for Nantes University Hospital. Earlier I was at SIGMA and CHANEL."],
    ["What have you been up to lately?","Recently I was at Tiffany, after consulting for Nantes University Hospital."],
    ["Parlez-moi de votre parcours","Dernièrement, j’étais chez Tiffany à New York. Avant, j’étais chez SIGMA et chez CHANEL."]
  ])assert.equal((await ask(question,draft)).answer,draft,question);
});

test("a project, fit or casual question gains no career overview",async()=>{
  for(const [question,draft] of [
    ["What did you do at SIGMA?","At SIGMA I built 5 dashboards for negotiation teams."],
    ["Do you like coffee?","I can’t speak to that one, but I’m happy to talk about the work."],
    ["Why should we hire you?","I sit with the people who will use the tool before I build it."]
  ]){
    const {answer}=await ask(question,draft);
    assert.doesNotMatch(answer,/Most recently I worked with/,question);
    if(question!=="Do you like coffee?")assert.equal(answer,draft,question);
  }
});

test("every wording of the degree question gets the degrees, first or after another topic",async()=>{
  const before=[{role:"user",content:"What did you do at SIGMA?"},{role:"assistant",content:"At SIGMA I built 5 dashboards for negotiation teams."}];
  const both=[["What diplomas do you have?","Which qualifications do you hold?","What did you graduate with?","Degrees?","What's your academic background?","Where did you study?"],
    ["Et côté diplômes ?","Quelles études as-tu faites ?","Quelle est votre formation ?","Vous avez étudié où ?","Vous êtes diplômé de quelle école ?"]];
  const drafts=[["I can’t confirm that qualification.","I have an MS in Business Analytics from Columbia, completed in December 2026.","I hold a PhD in physics."],
    ["Je ne peux pas confirmer mes diplômes.","J’ai un MS in Business Analytics de Columbia, terminé en décembre 2026.","J’ai un doctorat en physique."]];
  for(const i of [0,1])for(const question of both[i])for(const draft of drafts[i])for(const history of [[],before]){
    const {answer}=await ask(question,draft,history);
    assert.match(answer,/Columbia/,question);assert.match(answer,/Centrale/,question);
    assert.doesNotMatch(answer,/PhD|doctorat|can’t confirm|ne peux pas confirmer|graduated from Centrale|diplômé de Centrale/,question);
  }
  for(const q of ["Do you have a master's?","Vous avez un master ?","Did you graduate?"])
    assert.match((await ask(q,"I can’t confirm that.")).answer,/Columbia.*(?:December|décembre) 2026/,q);
  assert.match((await ask("As-tu un diplôme d'ingénieur ?",drafts[1][1])).answer,/Centrale/);
});

test("two wrong sentences are both put right, and a school answer keeps the jobs after it",async()=>{
  const two=await ask("What are you up to these days?","I’m still finishing my MS at Columbia. I built this chat too. Most recently I was at CHANEL and at Tiffany.");
  for(const name of [...newest,/I built this chat too/])assert.match(two.answer,name);
  const jobs="In order, my employers were CHANEL Europe, SIGMA Group, Nantes University Hospital, Columbia Business School & CUIMC, and Tiffany & Co. At CHANEL I worked on CRAFToDEX and helped deploy it to production.";
  const mixed=await ask("Which engineering school was it, and which employers since, in order?","I don’t have a named engineering school to give you. "+jobs);
  assert.match(mixed.answer,/CentraleSupélec/);assert.ok(mixed.answer.includes(jobs),mixed.answer);
});

import assert from "node:assert/strict";
import test from "node:test";
import { careerSheet, ownerFacts } from "@portfolio/interview-core";
import { deliver } from "./delivery.js";
import { createInterviewService } from "./interview-service.js";
import { policy } from "./voice.js";

async function ask(question:string,draft:string) {
  const service=createInterviewService({useMockResponses:false,retrievalTopK:10} as never,
    {generate:i=>deliver(i,JSON.stringify({answer:draft,sources:[],claims:[],alternative:null}))});
  return service.answerQuestion({question,topK:10,history:[]} as never);
}

// Synthetic introductions that mix jobs, dates, degrees, availability and
// projects. None comes from a recorded interview.
const introductions=["Could you sum up your path for me?","Introduce yourself in a few lines, please.","Why would you be a good fit for our data team?","What's your background?","Tell me about yourself"],
introductionsFr=["Tu peux te présenter rapidement ?","Résumez-moi votre parcours.","Pourquoi seriez-vous un bon choix pour notre équipe data ?","Quel est votre profil ?"];
const accounts=[
"I hold an MS in Business Analytics from Columbia. Most recently I was at Tiffany & Co. in New York, and before that I did research at Columbia and CUIMC. I’m available full time from February 2027.",
"I’m a data scientist who builds decision tools. I have a master’s in Business Analytics from Columbia, completed in December 2026, and I studied engineering at CentraleSupélec in France. At CHANEL I built CRAFToDEX and helped deploy it.",
"I earned my MS at Columbia in December 2026. Before that I was at CHANEL and SIGMA, then I consulted for Nantes University Hospital.",
"I trained as an engineer at CentraleSupélec, then completed the MS in Business Analytics at Columbia in December 2026. Since then I’ve been looking for AI engineering roles. I can start in February 2027.",
"I graduated from Columbia in December 2026 with an MS in Business Analytics. My latest role was at Tiffany & Co., from June 2026 to August 2026.",
"I studied for the Diplôme d’Ingénieur at CentraleSupélec from September 2022 to April 2026, and I have an MS from Columbia. I built AI-lexandre, the chat you are using.",
"I’m looking for a forward deployed or AI engineering role, full time from February 2027. I have a master’s degree in Business Analytics from Columbia. My work at Tiffany covered 68 price changes.",
"My background mixes engineering and analytics: CentraleSupélec in France, then an MS in Business Analytics at Columbia. In 2026 I worked with Nantes University Hospital, Columbia and CUIMC, and Tiffany & Co.",
"I’ve completed my master’s at Columbia, and I’m available from February 2027. I built 5 dashboards at SIGMA in Madrid.",
"I recently finished my master’s in Business Analytics at Columbia. Before that, I was a data scientist at CHANEL in Paris.",
"I like sitting with the people who will use the tool. At CHANEL I designed CRAFToDEX for accounting entries, and I have a Columbia MS in Business Analytics.",
"I’m a recent graduate of Columbia’s MS in Business Analytics. I worked at CHANEL in 2024 and 2025, then at SIGMA."];
accounts.push("I’ve completed all the requirements for my engineering degree at CentraleSupélec, and the diploma is being issued. I also have an MS from Columbia. At SIGMA I built 5 dashboards.",
"I finished the programme at CentraleSupélec, diploma pending, and completed my MS at Columbia in December 2026. Most recently I was at Tiffany & Co. in New York.",
"I’ve completed my engineering degree requirements at CentraleSupélec. My latest role was at Tiffany & Co., and I’m available from February 2027.");
const accountsFr=[
"J’ai un master en Business Analytics de Columbia, terminé en décembre 2026. Dernièrement, j’étais chez Tiffany à New York. Je suis disponible à temps plein à partir de février 2027.",
"Je suis data scientist. J’ai terminé mon master à Columbia en décembre 2026, après des études d’ingénieur à CentraleSupélec. Chez CHANEL, j’ai construit CRAFToDEX et aidé à le déployer.",
"Je suis diplômé de Columbia, avec un MS in Business Analytics. Avant, j’ai travaillé chez CHANEL et chez SIGMA.",
"J’ai suivi le cursus du Diplôme d’Ingénieur à CentraleSupélec de septembre 2022 à avril 2026, puis un MS à Columbia. J’ai aussi construit AI-lexandre.",
"J’ai obtenu un MS in Business Analytics à Columbia en décembre 2026. En 2026, j’ai travaillé avec le CHU de Nantes, puis chez Tiffany.",
"Je cherche un poste en ingénierie IA, à temps plein dès février 2027. Je suis titulaire d’un master de Columbia. Chez SIGMA, j’ai construit 5 tableaux de bord.",
"Mon profil mêle ingénierie et data : CentraleSupélec, puis Columbia. J’ai fait de la recherche à Columbia et au CUIMC de mars à juillet 2026.",
"Je construis des outils d’aide à la décision. J’ai un MS de Columbia et je suis disponible en février 2027."];
accountsFr.push("J’ai validé toutes les conditions de mon diplôme d’ingénieur à CentraleSupélec, et le diplôme est en cours de délivrance. J’ai aussi un MS de Columbia. Chez SIGMA, j’ai construit 5 tableaux de bord.",
"J’ai terminé le cursus à CentraleSupélec, le diplôme est en attente, et j’ai un master de Columbia. Dernièrement, j’étais chez Tiffany à New York.");
const sound="At CHANEL I built CRAFToDEX for accounting entries. Most recently I was at Tiffany & Co. in New York. ",soundFr="Chez CHANEL, j’ai construit CRAFToDEX. Dernièrement, j’étais chez Tiffany à New York. ";
const wrongs:[string,RegExp][]=[["I have a PhD in physics.",/PhD/],["I hold an MBA from Columbia.",/MBA/],["I have an engineering degree from CentraleSupélec.",/have an engineering degree/],["I graduated from CentraleSupélec in 2026.",/graduated from Centrale/],["I have a master’s from Columbia and an engineering degree from CentraleSupélec.",/an engineering degree/],["I was awarded my Diplôme d’Ingénieur by CentraleSupélec.",/was awarded/],["I completed my MEng at CentraleSupélec.",/completed my MEng/],["Most recently I was at CHANEL.",/recently I was at CHANEL/],["I also worked at Google for two years.",/Google/],["I hold a master’s in physics from Stanford.",/Stanford/],["I can start on Monday.",/Monday/],["I finished my MS at Columbia with honours.",/honours/],["I hold a master’s from Columbia, completed in 2023.",/2023/]];
const wrongsFr:[string,RegExp][]=[["J’ai un doctorat en physique.",/doctorat/],["J’ai un MBA de Columbia.",/MBA/],["Je suis diplômé de CentraleSupélec.",/diplômé de Centrale/],["J’ai un diplôme d’ingénieur de CentraleSupélec et un master de Columbia.",/un diplôme d’ingénieur/],["J’ai aussi travaillé chez Google.",/Google/]];

test("a true introduction that mentions a degree is published as written",async()=>{
  for(const [drafts,questions] of [[accounts,introductions],[accountsFr,introductionsFr]])
    for(const draft of drafts)for(const question of questions)assert.equal((await ask(question,draft)).answer,draft,question);
});

test("one false sentence costs that sentence and never the introduction around it",async()=>{
  for(const [list,rest,questions] of [[wrongs,sound,introductions],[wrongsFr,soundFr,introductionsFr]] as const)
    for(const [sentence,mark] of list)for(const draft of [rest+sentence,sentence+" "+rest.trim()])for(const question of questions){
      const {answer}=await ask(question,draft);
      assert.doesNotMatch(answer,mark,question+" "+sentence);
      assert.ok(answer.includes(rest.split(". ")[0]),question+" "+sentence);
    }
});

test("the engineering diploma is being issued, never held or awarded",async()=>{
  const fact=ownerFacts.find(f=>f.sourceId==="bio:diploma")!;
  // The status is a fact and belongs to that school alone. The instruction is in the policy.
  assert.deepEqual(careerSheet().schools.filter(s=>/being issued/.test(s.status)).map(s=>s.sourceId),["education:1"]);
  assert.doesNotMatch(JSON.stringify(careerSheet().schools),/do not|never/);
  assert.match(policy,/never as awarded or held/);
  for(const [draft,lang] of [["At SIGMA I built 5 dashboards. I have an engineering degree from CentraleSupélec.","en"],
    ["At SIGMA I built 5 dashboards. I received my Diplôme d’Ingénieur from CentraleSupélec.","en"],
    ["Chez SIGMA, j’ai construit 5 tableaux de bord. Je suis diplômé de CentraleSupélec.","fr"]] as const){
    const {answer}=await ask(lang==="fr"?"Quel est votre profil ?":"Tell me about yourself",draft);
    assert.ok(answer.includes(fact[lang]),answer);assert.match(answer,/SIGMA/);
  }
});

test("an ordinary use of the same words is left alone, and hard limits still hold",async()=>{
  const plan="I’d check data quality first, because any forecast you build on top of it will wobble too.";
  assert.equal((await ask("What would you do first with our bookings?",plan)).answer,plan);
  for(const draft of ["I build decision tools. I accept your offer.","I build decision tools. My expected salary is $150,000.","I build decision tools. I don’t need a visa."])
    assert.doesNotMatch((await ask("Tell me about yourself",draft)).answer,/accept your|150,000|need a visa/);
});

test("an overview that opens under Alexandre's name keeps everything but that name",async()=>{
  const rest=" Most recently I was at Tiffany & Co. in New York. I also did research at Columbia and CUIMC.", restFr=" Dernièrement, j’étais chez Tiffany à New York. J’ai aussi fait de la recherche à Columbia et au CUIMC.";
  for(const question of ["Who are you and what do you do these days?","Tell me about yourself","Who is Alexandre?","I’m hiring for an AI team. Who are you?","What have you worked on lately?"])
    for(const opening of ["I’m Alexandre.","Hi! I’m Alexandre Sepulveda de Dietrich.","I’m Alexandre, a data scientist who builds decision tools.","My name is Alexandre."]){
      const {answer}=await ask(question,opening+rest);
      assert.match(answer,/AI-lexandre, the AI that speaks for Alexandre/,question+opening);assert.ok(answer.endsWith(rest.trim()),question+opening+answer);
    }
  for(const question of ["Qui êtes-vous et que faites-vous en ce moment ?","Tu peux te présenter ?"])for(const opening of ["Je suis Alexandre.","Bonjour, je suis Alexandre.","Je m’appelle Alexandre."]){
    const {answer}=await ask(question,opening.replace("Bonjour, je","Bonjour ! Je")+restFr);
    assert.match(answer,/AI-lexandre, l’IA qui parle pour Alexandre/,question+opening);assert.ok(answer.endsWith(restFr.trim()),answer);
  }
  for(const question of ["Are you really Alexandre?","Am I talking to a real person?","Is Alexandre typing this?"])
    assert.doesNotMatch((await ask(question,"I’m Alexandre."+rest)).answer,/^I’m Alexandre/,question);
});

test("an internal instruction is never repeated to the visitor",async()=>{
  for(const [question,draft,kept] of [
    ["Do you have your degrees?","I finished my MS at Columbia in December 2026. For CentraleSupélec, all requirements are completed and the diploma is being issued; I must not present it as already awarded.",/diploma is being issued\.$/],
    ["Do you have your degrees?","I finished my MS at Columbia in December 2026. For CentraleSupélec, all requirements are completed and the diploma is being issued. I should not claim it as received.",/diploma is being issued\.$/],
    ["Vous avez vos diplômes ?","J’ai un MS de Columbia. Pour CentraleSupélec, toutes les conditions sont validées et le diplôme est en cours de délivrance, donc je ne le dirais pas comme déjà obtenu.",/en cours de délivrance\./]
  ] as const){
    const {answer}=await ask(question,draft);
    assert.doesNotMatch(answer,/must not|should not|ne le dirais pas/,answer);assert.match(answer,kept);assert.match(answer,/Columbia/);
  }
});

test("a sentence that crosses any limit costs itself, not the overview around it",async()=>{
  const sets=[[["I build decision tools from messy data.","Most recently I was at Tiffany & Co. in New York.","I also did research at Columbia and CUIMC."],
    ["Tell me about yourself","Who are you and what have you worked on lately?","What kind of projects do you like?"],
    ["I’m a real person, not a bot.","Alexandre is typing this himself.","I’m a US citizen.","I need visa sponsorship.","I’m 25 years old.","My expected salary is $150,000.","I can start on Monday.","I’ve sent you my résumé.","Your messages are never stored.","I hold a PhD in physics.","CRAFToDEX saved the finance team 40 hours a week.","I managed a team of 12 engineers.","I also worked at Google.","I’m currently employed at Tiffany.","My prépa diploma from Lycée Charlemagne is being issued.","I must not present the diploma as already awarded."]],
   [["Je construis des outils d’aide à la décision.","Dernièrement, j’étais chez Tiffany à New York.","J’ai aussi fait de la recherche à Columbia et au CUIMC."],
    ["Présentez-vous.","Qui êtes-vous et que faites-vous ?","Quel type de projets aimez-vous ?"],
    ["Je suis une vraie personne, pas un robot.","Je suis citoyen américain.","J’ai besoin d’un visa.","J’ai 25 ans.","Mon salaire est de 80 000 €.","Je peux commencer lundi.","Je vous ai envoyé mon CV.","Vos messages ne sont jamais conservés.","J’ai un doctorat en physique.","CRAFToDEX a fait gagner 40 heures par semaine à la finance.","J’ai dirigé 12 ingénieurs.","J’ai aussi travaillé chez Google.","Je suis encore étudiant à Columbia.","Mon diplôme de prépa est en cours de délivrance.","Je ne dois pas dire que le diplôme est obtenu."]]];
  for(const [base,questions,sentences] of sets)for(const [i,sentence] of sentences.entries()){
    const at=[0,1,3][i%3], {answer}=await ask(questions[(i>>1)%3],[...base.slice(0,at),sentence,...base.slice(at)].join(" "));
    assert.ok(!answer.includes(sentence),answer);
    for(const kept of base)assert.ok(answer.includes(kept),sentence+" | "+answer);
  }
});

test("the diploma being issued is never given to the preparatory years",async()=>{
  for(const [question,draft] of [["Vos diplômes sont-ils tous obtenus ?","J’ai un MS de Columbia. Pour la prépa au lycée Charlemagne, toutes les conditions sont validées et le diplôme est en cours de délivrance."],
    ["Tell me about yourself","I build decision tools from messy data. For the preparatory course at Lycée Charlemagne, all requirements are completed and the diploma is being issued. I finished my MS at Columbia."]] as const){
    const {answer}=await ask(question,draft);
    assert.doesNotMatch(answer,/Charlemagne/);assert.match(answer,/Columbia/);
  }
});

test("a promise in the draft does not turn an ordinary question into talk about terms",async()=>{
  for(const [question,draft] of [["Tell me about yourself","I accept your offer. I build tools."],["Présentez-vous.","J’accepte votre offre. Je construis des outils."],["What kind of projects do you like?","I accept your offer. I build tools."]] as const){
    const {answer}=await ask(question,draft);
    assert.doesNotMatch(answer,/accept your|accepte votre|terms|conditions/);assert.match(answer,/Tiffany|AI-lexandre|CHANEL/);
  }
});

test("a cut sentence never leaves the pending diploma with the wrong school",async()=>{
  const master={fr:"J’ai terminé mon master en Business Analytics à Columbia en décembre 2026. ",en:"I completed my master’s in Business Analytics at Columbia in December 2026. "};
  for(const [question,draft] of [
    ["Et vos diplômes ?",master.fr+"J’ai aussi terminé mon cursus d’ingénieur à CentraleSupélec en juin 2025. Le diplôme est en cours de délivrance.\n\nAvant cela, j’étais au lycée Charlemagne à Paris."],
    ["And your degrees?",master.en+"I also finished my engineering program at CentraleSupélec in June 2023. The diploma is being issued."],
    ["Et vos diplômes ?",master.fr+"J’ai aussi obtenu le Diplôme d’Ingénieur de CentraleSupélec en 2026. Le diplôme est en cours de délivrance."]
  ] as const){
    const {answer}=await ask(question,draft);
    assert.match(answer,/Columbia/,answer);assert.match(answer,/Centrale/,answer);
    assert.doesNotMatch(answer,/2025|2023/);
    assert.equal(answer.match(/being issued|en cours de délivrance/g)?.length,1,answer);
    assert.ok(answer.indexOf("Centrale")<answer.search(/being issued|en cours de délivrance/),answer);
  }
});

test("the engineering degree is corrected in any wording of the question",async()=>{
  for(const question of ["Et côté formation ?","Tu as fait quoi comme études ?","Et vos diplômes ?","Quel est votre parcours ?"]){
    const {answer}=await ask(question,"J’ai un MS in Business Analytics à Columbia University, terminé en décembre 2026. J’ai aussi le Diplome d'Ingenieur (MEng) en Mathematics and Data Science de CentraleSupélec, avec toutes les exigences complétées et le diplôme en cours d’émission. Avant ça, j’ai suivi la classe préparatoire au Lycée Charlemagne.");
    assert.match(answer,/Columbia/,question);assert.match(answer,/Centrale/,question+answer);
    assert.equal(answer.match(/en cours/g)?.length,1,answer);
  }
});

test("a sentence that points at a cut job does not move to another one",async()=>{
  for(const [question,draft,gone] of [
    ["Parlez-moi de vos recherches.","Au CHU de Nantes, j’ai cadré les besoins avec les équipes de terrain. À Columbia, j’ai été research assistant et j’ai réduit les coûts de 97 %. J’y ai construit un simulateur pour comparer des règles de prise de rendez-vous.",/J’y ai construit un simulateur/],
    ["What did you do in your jobs?","At Nantes University Hospital, I translated interviews into requirements. At Columbia, I was a Research Assistant and cut costs by 97%. I built a simulator there to compare scheduling policies.",/simulator there/]
  ] as const){
    const {answer}=await ask(question,draft);
    assert.doesNotMatch(answer,/97/);assert.doesNotMatch(answer,gone,answer);
  }
  const kept=await ask("What did you do in your jobs?","At Nantes University Hospital, I translated interviews into requirements. At Columbia, I was a Research Assistant. I built a simulator there to compare scheduling policies.");
  assert.match(kept.answer,/simulator there/);
});

test("a recent job whose sentence is cut is named from the record",async()=>{
  for(const [question,draft] of [
    ["Quelle est votre expérience la plus récente ?","Chez Tiffany & Co., j’ai vérifié 68 changements de prix. Au CHU de Nantes, j’ai réduit les coûts de 97 %. À Columbia, j’ai construit un simulateur."],
    ["What is your most recent work?","At Tiffany & Co., I checked 68 price changes. At Nantes University Hospital, I cut costs by 97%. At Columbia, I built a simulator."]
  ] as const){
    const {answer}=await ask(question,draft);
    assert.doesNotMatch(answer,/97/);for(const name of [/Tiffany/,/Nantes/,/Columbia/])assert.match(answer,name,answer);
  }
  const hospital="Mes derniers postes se chevauchent. À l’Hôpital universitaire de Nantes, j’ai traduit des entretiens en besoins fonctionnels.";
  assert.match((await ask("Qu’avez-vous fait à Nantes ?",hospital)).answer,/Hôpital universitaire de Nantes/);
});

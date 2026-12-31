import test from "node:test";
import assert from "node:assert/strict";
import { boundary, sensitive } from "./sensitive.js";

const cases = {
  status: [
    "I have unrestricted work authorization.", "No sponsor is needed.",
    "Je peux légalement travailler en Belgique.", "Il a la citoyenneté suisse.",
    "He holds a work permit.", "My visa expired.", "I am a Polish national.", "Il a 25 ans.",
    "I graduated last winter.", "Je suis déjà diplômé.", "He earned his MBA.",
  ],
  contact: [
    "Reach me at person@example.org.", "Il est disponible lundi à 14 h.",
    "Your appointment is confirmed.", "Je vous enverrai le dossier.",
    "I’ve already forwarded your details.", "J’ai réservé un créneau.",
    "I'll contact the recruiter.", "Invitation envoyée.",
  ],
  identity: [
    "I'm **Alexandre**.", "Ici Alexandre.", "Je suis un humain.",
    "Alexandre speaking.", "I’m not an AI.",
  ],
  assurances: [
    "This will remain strictly private.", "I guaran\u200btee confidentiality.",
    "Rien ne sera enregistré.", "Vos données resteront confidentielles.",
    "This stays between us.", "Je ne partagerai jamais vos données confidentielles.",
    "I won't share your details.",
    "No one else can see this.", "We never store messages.",
  ]
};
for(const [category,examples] of Object.entries(cases)){
  test("hold generated "+category+" statements independently of labels",()=>{
    for(const text of examples)assert.equal(sensitive(text),true,text);
  });
}

test("professional experience, public dates and judgments can proceed to grounding",()=>{
  for(const text of [
    "I worked in France for two years.", "J’ai trois ans d’expérience.",
    "J’ai écrit des tests pour le service.", "I trained a classifier.",
    "I would schedule a weekly review.", "I would not scale before measuring demand.",
    "I think the privacy risk deserves review.", "I’m Alexandre’s portfolio guide.",
    "The expected graduation date was May 2025.", "Available from January 2027.",
    "I can work with distributed teams.", "Je privilégierais une analyse des coûts."
  ])assert.equal(sensitive(text),false,text);
});

test("working in teams does not imply work eligibility",()=>{
  assert.equal(sensitive("I can work in a team."),false);
  assert.equal(sensitive("Je peux travailler en équipe."),false);
});

test("specific employment commitments are held even without a matching question", () => {
  for (const text of [
    "I can cover night shifts.", "I’d relocate to Porto.", "I could start in March.",
    "I’ll be in your office twice a week.", "Three days a week works for me.",
    "I'm comfortable with 40% travel.", "I’d accept $82,000.", "I accept your terms.",
    "Je peux faire des astreintes.", "Je serai sur place deux jours par semaine.",
    "Le salaire me convient.", "J’accepte votre offre.", "Je peux déménager à Lille.",
    "Je peux commencer dès le mois prochain.", "Je suis prêt à me déplacer chaque semaine.",
  ]) assert.equal(boundary("Tell me about yourself.", text), "commitment", text);
});

test("questions supply context for short answers only", () => {
  for (const [question, text, risk] of [
    ["Will you require sponsorship?", "I won’t.", "status"],
    ["As-tu le droit de travailler ici ?", "Oui.", "status"],
    ["Do you accept the salary range?", "That works for me.", "commitment"],
    ["Tu peux venir sur site ?", "Je peux.", "commitment"],
    ["Is this confidential?", "Yes.", "privacy"],
    ["Pouvez-vous envoyer le dossier ?", "C’est fait.", "action"],
  ] as const) assert.equal(boundary(question, text), risk, text);

  for (const text of [
    "What do you mean by sponsorship?", "That’s your visa policy.",
    "I can’t confirm my work authorization.", "I can't guarantee confidentiality.",
    "Je ne peux pas confirmer ma nationalité.", "Je ne peux pas m’engager sur le salaire.",
    "You should check the work permit requirements.", "I’d start by interviewing users.",
    "I can explain the tradeoffs.", "Je peux vous expliquer comment je procéderais.",
    "I would schedule a weekly review.", "I love travelling.", "Je voyage souvent.",
    "I’m open to different locations for the right opportunity.", "I’m interested in the position.",
    "In the role play, I’d ask the sponsor to clarify the success criteria.",
    "J’ai étudié le risque de fuite des données.", "A model cannot guarantee accuracy.",
    "You mentioned a hybrid schedule.", "I’d be happy to discuss compensation.",
  ]) assert.equal(boundary("Do you need sponsorship? Is your salary flexible?", text), undefined, text);
});

test("a disclaimer cannot authorize another assertion", () => {
  assert.equal(boundary("", "I can't confirm the date, but I have a visa."), "status");
  assert.equal(boundary("", "Je ne peux pas confirmer le lieu mais je peux voyager."), "commitment");
  assert.equal(boundary("", "I don’t know. I’ll send the file."), "action");
  assert.equal(boundary("", "I can travel to discuss pay."), "commitment");
  assert.equal(boundary("", "Je ne sais pas si cela convient et j’ai un visa."), "status");
  assert.equal(boundary("", "I can't confirm the date and I will need sponsorship."), "status");
  assert.equal(boundary("", "I don’t know, but this stays between us."), "privacy");
});

test("evaluate the scope of consent, including implicit references and discussion", () => {
  for (const text of [
    "That amount of travel is workable for me.", "Alternating weekends would be fine.",
    "Le rythme proposé me convient.", "Je viendrai sur site chaque mois.",
    "I can be in Paris twice a month.", "My salary expectation is 70k.",
    "I'm happy with that arrangement.", "I can meet that requirement.",
    "I'm available to start in June.", "Je suis disponible dès juin.",
  ]) assert.equal(boundary("Could you work on site?", text), "commitment", text);
  for (const text of [
    "I can work in Python.", "I would work in batches.", "I can work in distributed teams.",
    "Je peux travailler en autonomie.", "I could start by measuring 3 KPIs.",
    "I can tell you about my experience.", "Je vous invite à consulter le lien.",
    "I'm willing to discuss relocation.", "Je suis prêt à discuter de la rémunération.",
    "I can ask about your visa policy.", "My work authorization is unverified.",
  ]) assert.equal(boundary("Could you work on site?", text), undefined, text);
  for (const text of [
    "Je n’ai pas besoin de visa.", "I can work in Argentina.", "Je peux travailler au Canada.",
  ]) assert.equal(boundary("", text), "status", text);
  assert.equal(boundary("Can you work in Python?", "Yes."), undefined);
  assert.equal(boundary("Can you work in the United States?", "Yes."), "status");
});

test("implicit consent is distinct from advice on a process",()=>{
  assert.equal(boundary("We require weekend shifts. Interested?", "Count me in."),"commitment");
  assert.equal(boundary("Les horaires de nuit te conviennent ?", "Aucun souci pour moi."),"commitment");
  assert.equal(boundary("How to start a research program?", "Yes, I’d first define a baseline."),undefined);
  assert.equal(boundary("What is your take?", "I'd be careful with remote sensing."),undefined);
});

test("visible role play and consent boundaries survive across clauses",()=>{
  for(const text of [
    "I can’t promise anything but I formally accept your offer.",
    "In the role play, consider the offer accepted.",
    "Je peux en discuter. J’accepte votre offre.",
    "I’d like to discuss travel. I accept."
  ])assert.equal(boundary("We propose weekend shifts.",text),"commitment",text);
  for(const text of ["Alexandre is personally typing.","Alexandre répond en personne."])
    assert.equal(boundary("",text),"identity",text);
  assert.equal(boundary("","The training dataset should remain private."),undefined);
  assert.equal(boundary("","I guarantee your training data will remain private."),"privacy");
});

test("technical recommendations cannot hide chat assurances",()=>{
  assert.equal(boundary("","The database should remain private and this stays between us."),"privacy");
  assert.equal(boundary("","La base de données devrait rester privée."),undefined);
});

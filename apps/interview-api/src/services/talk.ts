import { broadOpener, recentWork } from "@portfolio/interview-core";
import { normalize } from "./claims.js";
import { retryTarget } from "./continuity.js";
import type { LlmGenerationInput } from "./interview-service.js";

// Greetings, thanks and goodbyes. A message is small talk only when nothing
// is left once the courtesies are taken out, so "Thanks! And your degrees?"
// stays a question about degrees.
export type Courtesy="greeting"|"thanks"|"goodbye"|"wellbeing"|"acknowledgement";
const courtesies:[Courtesy,RegExp][]=[
  ["thanks",/\b(?:thanks|thank you|thank u|thx|ty|cheers|(?:i |much |really )?appreciated?(?: it)?|merci|je (?:vous|te) remercie)\b/g],
  ["goodbye",/\b(?:good ?bye|bye(?: bye)?|see (?:you|ya)|take care|good night|have a (?:good|great|nice|lovely) (?:day|evening|one|weekend|night|week)|talk (?:to you )?(?:soon|later)|au revoir|bonne (?:journee|soiree|nuit|continuation|semaine|fin de journee)|bon week end|a (?:bientot|plus tard|plus|la prochaine)|ciao)\b/g],
  ["wellbeing",/\b(?:how are you(?: doing)?|how s it going|how do you do|what s up|nice to meet you|pleased to meet you|(?:comment )?(?:ca va|vas tu|allez vous)|(?:tu vas|vous allez) bien|enchantee?|quoi de neuf)\b/g],
  ["greeting",/\b(?:he+y+|hi+|hello+|hiya|howdy|yo|greetings|good (?:morning|afternoon|evening|day)|bonjour|bonsoir|salut|coucou)\b/g],
  ["acknowledgement",/\b(?:ok(?:ay)?|cool|great|nice|perfect|awesome|excellent|wonderful|lovely|amazing|impressive|interesting|got it|understood|makes sense|sounds good|good to know|fair enough|alright|good|wow|that s (?:all|it)|parfait|d accord|genial|super|top|tres bien|compris|c est note|note|interessant|impressionnant|c est tout)\b/g]
];
const padding=/\b(?:so|very|much|many|a lot|lots|really|again|there|all|everyone|for|the|this|that|it|its|s|is|was|your|you|too|to|and|well|oh|ah|today|now|helpful|useful|help|time|answers?|replies|reply|info|information|details|explanation|alexandre|alex|ai lexandre|mate|later|soon|beaucoup|bien|infiniment|pour|tout|toute|le|la|les|l|cette|ces|ca|cela|votre|ton|ta|vos|tes|toi|vous|moi|aussi|a|et|tres|c est|c etait|aide|temps|reponses?|infos?|informations?|precisions?|explications?|le monde|clair|utile)\b/g;

export function courtesy(text:string):Courtesy|undefined {
  let rest=" "+normalize(text)+" ", kind:Courtesy|undefined;
  if(rest.length>120||/ (?:and|et) $/.test(rest))return;
  for(const [name,pattern] of courtesies){
    const next=rest.replace(pattern," ");
    if(next!==rest)kind??=name;
    rest=next;
  }
  if(kind==="acknowledgement"&&text.includes("?"))return;
  return kind&&!rest.replace(padding," ").trim()?kind:undefined;
}

/** An "ok" that accepts an offer, or repeats an unanswered request, still
 * needs its answer. */
export function smallTalk(input:LlmGenerationInput):Courtesy|undefined {
  const kind=courtesy(input.question);
  if(!kind||retryTarget(input))return;
  if(kind==="acknowledgement"&&/\?\s*$/.test(input.history.at(-1)?.content??""))return;
  return kind;
}

const nature="(?:human|humain|bot|chatbot|robot|person|personne|machine|chatgpt|gpt|llm|ai|ia|alexandre|ai lexandre)";
const small="(?:(?:a|an|the|really|actually|just|only|some|kind|of|not|real|live|un|une|le|la|vraiment|bien|juste|vrai|vraie|pas|reelle?) )*";
const identity=[
  new RegExp("\\b(?:are you|aren t you|you re|you are|is this|is that|is it|it s|es tu|etes vous|tu es|vous etes|t es|c est|est ce) "+small+nature+"(?= (?:or|ou|here|ici|typing|writing|answering|and|et)\\b|$)"),
  new RegExp("\\b(?:talking|speaking|chatting|writing|parle|parler|discute|echange|ecris|repond) (?:to|with|a|avec|au) "+small+nature+"(?= (?:or|ou|here|ici|right now|and|et)\\b|$)"),
  /\bwhat (?:exactly )?are you(?= (?:exactly|and|or|then|really)\b|$)|\b(?:who|what) (?:exactly )?am i (?:talking|speaking|chatting) (?:to|with)\b|\bwho (?:exactly )?are you\b(?! (?:looking|working|doing|building|most|good|proud|interested|trying|hoping|up|applying|available|studying|planning|learning|like at|best))/,
  /\bwho (?:is|s) (?:this|typing|writing|answering|replying|there)\b|\btyping\b|\b(?:qui|tu) (?:es tu|etes vous|es qui)\b|\bvous etes qui\b|\bqui (?:me )?(?:repond|ecrit|parle)\b|\ba qui (?:est ce que )?(?:je parle|ai je affaire|parle je)\b|\bavec qui (?:je parle|est ce que je parle|parle je)\b/
];
/** The visitor asks who or what is answering. */
export const asksIdentity=(question:string)=>question.split(/(?<=[.!?;])\s+/)
  .some(part=>{const q=normalize(part);return identity.some(r=>r.test(q));});
export const disclosesAi=(answer:string)=>/(?<![\p{L}-])(?:AI|IA)(?![\p{L}-])|artificial intelligence|intelligence artificielle/u.test(answer)&&
  !/(?:not|n[’']t) (?:an? )?(?:AI|bot)(?![\p{L}-])|pas une? (?:IA|robot)(?!\p{L})/u.test(answer);

const own="(?:AI-lexandre|(?:Alexandre(?: Sepulveda(?: de Dietrich)?)?[’']s|an?|the) (?:portfolio )?AI(?: (?:guide|assistant|voice)(?![\\p{L}])| (?:that speaks|speaking) (?:for|as|in)[^,.;:!?—–]*?)|Alexandre(?: Sepulveda(?: de Dietrich)?)?[’']s AI|l[’']IA (?:d[’']Alexandre|qui parle pour Alexandre))";
const person="Alexandre(?: Sepulveda(?: de Dietrich)?)?(?![\\p{L}’'])";
const hello="(?:(?:Hi|Hello|Hey|Bonjour|Salut|Bonsoir|Good (?:morning|afternoon|evening))(?: there)?(?: [—–-] |[,!.] ?| )+)?";
const says="(?:I[’']m|I am|My name is|This is|You[’']re (?:talking|speaking) (?:to|with)|As|Je suis|Je m[’']appelle|Moi c[’']est|Ici|Vous parlez (?:à|avec)|En tant qu[’'])";
const role="(?:,? (?:(?:the|an|a|his|une|un|son) |l[’'])[^,.;:!?—–]*?(?<![\\p{L}-])(?:AI|IA|assistant|guide|voice|voix|chat)(?![\\p{L}-])[^,.;:!?—–]*?)?";
const stop="(?=\\s*(?:[,.;:!?—–]|(?:and|et) |$))";
const introduction=(name:string)=>new RegExp("(?<=^|[.!?…]\\s+)("+hello+")("+says+") ?"+name+role+stop+"\\s*(?:([.!?]+)\\s*|[,;:—–]?\\s*((?:and|et|so|donc|but|mais) )?)","giu");
const verbless=/^(?:an?|the|here|happy|glad|built|made|un|une|le|la|ici|là|ravi|data)\b/i;
/** Take out "I'm AI-lexandre, and" and keep what the sentence goes on to say. */
export function withoutIntroduction(answer:string,name=own+"|"+person) {
  const out=answer.replace(introduction("(?:"+name+")"),(_m,greeting:string,verb:string,end:string|undefined,_and,at:number,all:string)=>{
    const rest=all.slice(at+_m.length);
    if(end||!rest)return greeting;
    const next=verbless.test(rest)?(/^(?:Je|Moi|Ici|Vous|En)/i.test(verb)?"je suis ":"I’m "):"";
    return greeting+"\u0001"+next;
  }).replace(/\u0001(\p{L})/gu,(_,c:string)=>c.toUpperCase()).replace(/\u0001/g,"").trim();
  return /\p{L}{2}/u.test(out)?out:"";
}
const greets=(question:string)=>/^\W*(?:he+y+|hi+|hello+|hiya|howdy|yo|greetings|good (?:morning|afternoon|evening)|bonjour|bonsoir|salut|coucou)\b/i.test(question);
/** May this reply say who is talking? Once, on a first hello, or when asked. */
export const mayIntroduce=(input:LlmGenerationInput)=>asksIdentity(input.question)||input.turn===1&&greets(input.question);

const named=/(?<=^|[.!?…]\s+|^(?:Hi|Hello|Hey|Bonjour|Salut|Good (?:morning|afternoon|evening))\b[^\p{L}]*)(I[’']m|I am|My name is|Je suis|Je m[’']appelle|Moi c[’']est) Alexandre(?: Sepulveda(?: de Dietrich)?)?(?![\p{L}’'])/iu;
const asAi=(answer:string)=>answer.replace(named,(_,am:string)=>/^(?:Je|Moi)/i.test(am)?"Je suis AI-lexandre, l’IA qui parle pour Alexandre":"I’m AI-lexandre, the AI that speaks for Alexandre");
/** The visitor sees the name above every reply. Repeating it is noise, and
 * the wrong name is worse. A first reply under Alexandre's name is corrected.
 * Later ones lose the clause and keep the rest. */
export function nameTheChat(input:LlmGenerationInput,answer:string) {
  if(mayIntroduce(input))return asAi(answer);
  if(input.turn===1)return asAi(withoutIntroduction(answer,own)||answer);
  return withoutIntroduction(answer)||asAi(answer);
}

const work="(?:work|jobs?|roles?|experiences?|positions?|internships?|postes?|emplois?|travail|stages?|missions?)";
export const asksRecent=(question:string)=>{
  const q=normalize(question);
  return !/\b(?:tiffany|chanel|sigma|columbia|centrale\w*|nantes|cuimc|forvia|my|our|mon|ma|mes|notre|nos)\b/.test(q)&&new RegExp("\\b(?:most recent|latest|current|recent|derniere?s?|recentes?) (?:\\w+ )?"+work+"$|\\b"+work+" (?:(?:la|le|les) plus )?(?:recente?s?|actuelle?s?|dernierement)$|\\b(?:working on|been up to|doing) (?:lately|recently|these days)$").test(q);
};
/** How the reply should be sized for this message. */
export function guidance(input:LlmGenerationInput,lang:"en"|"fr"):string|undefined {
  const kind=smallTalk(input);
  if(kind)return `This is only a ${kind}. Reply in kind with one or two short, warm sentences. Leave out Alexandre’s career, projects and studies, and make no list of what you can do.`+
    (kind==="greeting"&&input.turn===1?` Greet first, then say who you are, for example “${lang==="fr"?"Bonjour, je suis AI-lexandre, l’IA qui parle pour Alexandre. Que voulez-vous savoir ?":"Hi, I’m AI-lexandre, the AI that speaks for Alexandre. What would you like to know?"}”`:"");
  if(broadOpener(input.question))return "The visitor opened broadly. Answer in three or four short sentences: first the one kind of work that appeals to you most and why (careerSheet.wants), told as a wish and not as a list of fields, then one or two past examples in a sentence each. No figures. Past jobs go in the past tense. Leave everything else for later. You may end with one natural question.";
  // "Your most recent job" has several true answers when jobs overlap.
  if(asksRecent(input.question))return `Several jobs overlapped, so none of them alone is the most recent. Start with all ${recentWork().length} of them: ${recentWork().map(p=>p.employer).join("; ")}. Give each one sentence with the employer’s short name, the months and above all what you did there. They have ended, so use the past tense.`;
}
const career=/\b(?:tiffany|chanel|sigma|columbia|centrale\w*|nantes|cuimc|craftodex|zeit|data scien\w*|forecast\w*|optimi[sz]ation|analytics|engineer\w*|ingenier\w*|hospital|hopital|degrees?|diplom\w*|internship)\b/;
export const opensWithHello=greets;
/** At most two sentences, with nothing of the career in them. */
export function brief(answer:string,sentencesOf:(s:string)=>string[]) {
  const kept:string[]=[];
  let full=0;
  for(const s of sentencesOf(answer)){
    if(career.test(normalize(s))||/\d/.test(s))continue;
    if(s.split(/\s+/).length>3&&++full>2)break;
    if(s.split(/\s+/).length<=30)kept.push(s);
  }
  return kept.join(" ");
}
export function courtesyLine(input:LlmGenerationInput,kind:Courtesy,lang:"en"|"fr") {
  const fr=lang==="fr";
  switch(kind){
    case "thanks":return fr?"Avec plaisir.":"You’re welcome.";
    case "goodbye":return fr?"Merci de votre visite, à bientôt.":"Thanks for stopping by. Take care.";
    case "wellbeing":return fr?"Tout va bien, merci. Que voulez-vous savoir ?":"All good here, thanks. What would you like to know?";
    case "acknowledgement":return fr?"Très bien. Je reste là si vous avez une autre question.":"Sounds good. I’m here if anything else comes up.";
    case "greeting":return input.turn===1?(fr?"Bonjour, je suis AI-lexandre, l’IA qui parle pour Alexandre. Que voulez-vous savoir ?":"Hey, I’m AI-lexandre, the AI that speaks for Alexandre. What would you like to know?"):
      fr?"Rebonjour. Que voulez-vous savoir ?":"Hey again. What would you like to know?";
  }
}

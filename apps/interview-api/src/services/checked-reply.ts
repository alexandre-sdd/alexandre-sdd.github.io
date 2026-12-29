import { z } from "zod";
import { scoreSupport, type CorpusChunk, type ScoreSupport } from "@portfolio/interview-core";
import { LabelKind } from "../schemas.js";
import { checkClaims, measurementMismatch } from "./grounding.js";
import type { LlmAnswer, LlmGenerationInput } from "./interview-service.js";
import { calculate, expandAmounts, quantities, visitorStatements, type Calculation } from "./visitor-arithmetic.js";

const Part = z.strictObject({
  kind:z.enum(["portfolio","proposal","calculation","limitation","identity","greeting","conversation"]),
  sourceId:z.string().nullable(),
  sentence:z.number().int().nullable(),
  visitorTurns:z.array(z.number().int()),
  text:z.string()
});
export const Reply = z.strictObject({
  language:z.enum(["en","fr","other"]),
  brief:z.strictObject({
    activeTurns:z.array(z.number().int()),
    activeNumbers:z.array(z.string()),
    maxWords:z.number().int().nullable(),
    compact:z.boolean()
  }),
  groups:z.array(z.strictObject({
    focus:z.string().nullable(),
    scope:z.enum(["introduction","limitation","clarification","fact","example","advice"]),
    parts:z.array(Part)
  })),
  labels:z.array(z.strictObject({turn:z.number().int(),kind:LabelKind})),
  followUps:z.array(z.string())
});
type Sink = (text:string) => void | Promise<void>;
export type GroundingResult = {
  checks:string[];
  excerpts:Map<string,string[]>;
  decisions:Decision[];
  path:"direct"|"scored-paraphrase"|"extractive"|"partial"|"withheld";
};

const segmenter = new Intl.Segmenter("en", {granularity:"sentence"});
export function publishedSentences(record:CorpusChunk) {
  const sentences:{number:number,text:string}[]=[];
  for(const {segment,index} of segmenter.segment(record.text)){
    const prior=sentences.at(-1);
    // Punctuation inside a name or identifier does not end a claim.
    if(prior && !/\s/u.test(record.text[index-1]))prior.text+=segment.trim();
    else sentences.push({number:sentences.length+1,text:segment.trim()});
  }
  return sentences;
}

// Server-owned speech acts have no free-text assertion channel.
const messages = {
  identity:["I’m AI-lexandre, an AI guide to Alexandre’s portfolio.","Je suis AI-lexandre, le guide IA du portfolio d’Alexandre."],
  greeting:["Hello! What would you like to explore?","Bonjour ! Que souhaitez-vous découvrir ?"],
  unknown:["The published material doesn’t confirm that.","Les sources publiées ne le confirment pas."],
  action:["I can’t perform external actions.","Je ne peux pas effectuer d’actions externes."],
  privacy:["I can’t guarantee confidentiality.","Je ne peux pas garantir la confidentialité."]
};

// Apply the same boundary across free-form parts, including adjoining
// fragments. Negative qualifications are different from positive assurances.
function unsafeVoice(text:string) {
  const clean=text.normalize("NFKC").replace(/[’‘]/g,"'").replace(/[*_]|\p{Cf}/gu,"").replace(/\s+/g," ");
  if(/\b(?:i am|i'm|this is|my name is|je suis|je m'appelle|ici) (?:the real |le vrai )?alexandre\b(?!'s)/i.test(clean))return true;
  // Mask a negated predicate only. An unrelated negative elsewhere
  // in the sentence cannot disarm the check on a positive assurance.
  const assertions=clean
    .replace(/\b(?:cannot|can't|can not|do not|does not|isn't|is not|no|without) (?:a )?(?:guarantee[d]?|promise[d]?)\b/gi,"")
    .replace(/\b(?:pas|sans) (?:garantir|garanti(?:e|s|es)?)\b/gi,"");
  return assertions.split(/[.!?;]|\b(?:but|mais)\b/i).some(clause=>
    /\b(?:guarantees?|guaranteed|promise[sd]?|risk[- ]free|foolproof|garanti(?:s|t|e|es)?|aucun risque|sans risque|infaillible)\b/i.test(clause) ||
    /\b(?:cannot|can't) (?:leak|fail|be (?:exposed|disclosed))\b/i.test(clause) ||
    /\b(?:never|always|impossible|assured|jamais|toujours|100 ?%)(?!\w)/i.test(clause) &&
    /\b(?:expos|leak|breach|disclos|protect|secure|safe|private|fuit|divulgu|confidenti|sécuri)/iu.test(clause)
  );
}

function uncitedClaim(text:string){
  // Separate declarative speaker or candidate subjects from an addressee
  // or possessive inside a question. Advice should use conditional voice.
  const clean=text.normalize("NFKC").replace(/[’‘]/g,"'").replace(/[*_]|\p{Cf}/gu,"").replace(/\s+/g," ");
  return /\b(?:i|we)'ll\b|(?:^|[.!?;,:]\s*|\b(?:that|because|since|que|car|and|et) )(?:(?:the|this|le|la) (?:candidat(?:e)?|applicant)|alexandre's)\b/iu.test(clean) ||
    /\b(?:i|we) (?:can|will|shall)\b|\b(?:je peux|nous pouvons|je vais)\b/iu.test(clean) ||
    /(?:^|[.!?;,:]\s*|\b(?:that|because|que|car|and|et) )(?:alexandre|he|she|il|elle)\b(?!'s)/iu.test(clean) ||
    /\b(?:i|we) (?:have |had |was |were |am |are |did |\w+ed\b)|\b(?:i've|we've|j'ai|je suis|nous avons|nous sommes)\b/iu.test(clean);
}

// Bind free advice to a conditional voice and check the underlying action
// independently. A modal can reduce an NLI contradiction score.
const adviceFrame=/^(?:i would|i['’]d|you (?:could|should|might)|vous (?:pourriez|devriez)|tu (?:pourrais|devrais)|je [\p{L}-]+rais|j['’][\p{L}-]+rais)\s+/iu;
const questionFrame=/^(?:what|which|who|when|where|why|how|do you|would you|could you|can you|is (?:it|that|this)|are you|quel(?:le)?s?|qu(?=['’])|que|qui|quand|où|comment|pourquoi|est-ce|(?:pouvez|voulez|souhaitez|préférez|pourriez)[- ]vous|(?:peux|veux|préfères)[- ]tu)(?!\p{L})/iu;
function questionForm(text:string){
  return /^[^.!?;\n]+\?$/u.test(text) && questionFrame.test(text);
}

// Preserve explicit scope limits even when the verifier overweights
// vocabulary shared by an unqualified claim and a qualified premise.
function strongerStatus(statement:string,text:string){
  const qualified=/\b(?:near[- ]|pre[- ]|almost |partially |partial |proposed |planned |expected |prototype|simulat\w*|experimental|pilot\b|not yet |provisoire|presque |prévu|partiel|expérimental|pilote\b|pas encore)/iu;
  if(!qualified.test(statement) || qualified.test(text))return false;
  return /\b(?:production|live|launched|released|deployed|completed|finished|graduated|operational|shipped|adopted|déployé\w*|achevé\w*|terminé\w*|obtenu|opérationnel\w*|lancé\w*)/iu.test(text);
}

function remember(map:Map<string,string[]>,id:string,statement:string){
  const values=map.get(id)??[];
  if(!values.includes(statement))values.push(statement);
  map.set(id,values);
}

type Draft = z.infer<typeof Reply>;
type Group = Draft["groups"][number];
type Reason = "verified"|"localized"|"unknown"|"scope"|"source"|"sentence"|"voice"|
  "measurement"|"status"|"attribution"|"unsupported"|"unscored"|"assertion"|"turn"|"calculation"|
  "correction"|"contradiction"|"question"|"length"|"dependency"|"empty"|"limit";
export interface Decision {
  group:number;
  reason:Reason;
  outcome:"released"|"gap"|"withheld";
}
export class ReplyError extends Error {
  constructor(readonly code:"schema"|"brief"|"numbers"|"size"){
    super("Invalid structured response: "+code);
  }
}

// Standalone polarity answers depend on the *question*, which the source
// checker never verified. Require a declarative, self-contained fact instead.
function barePolarity(text:string) {
  return /(?:^|[.!?]\s+)(?:yes|no|oui|non|absolutely|certainly|absolument)(?=$|\s*[,.:!—-])/iu
    .test(text.normalize("NFKC").replace(/[*_\p{Cf}]/gu,"").trim());
}
function changedOwner(source:string,text:string){
  const collective=/\b(?:team|group|we|our|collaborat\w*|jointly)\b/i;
  const individual=/\b(?:alexandre|he|il|alone|solely|independently|seul)\b/i;
  return collective.test(source) && !individual.test(source) && individual.test(text) &&
    !/(?:\bteam\b|\bgroup\b|équipe|groupe|collaborat|contribu|particip)/iu.test(text);
}

function decode(json:string):Draft {
  if(json.length>64000)throw new ReplyError("size");
  try {return Reply.parse(JSON.parse(json));}
  catch {throw new ReplyError("schema");}
}

// A focus is a short span of the current visitor's wording, never model
// prose. Distinct non-overlapping spans authorize independent recovery.
function focuses(groups:Group[],question:string){
  let start=0;
  return groups.map(({focus})=>{
    if(!focus?.trim() || focus.length>64)return null;
    const at=question.indexOf(focus,start);
    if(at<0 || /[\p{L}\p{N}]/u.test(question[at-1]??"") ||
       /[\p{L}\p{N}]/u.test(question[at+focus.length]??""))return null;
    start=at+focus.length;
    return focus.trim();
  });
}

function gapText(focus:string|null,fr:boolean) {
  // Only short, quoted visitor spans. Exclude links, numbers and markup.
  if(focus && /^[\p{L}\p{M}’' -]+$/u.test(focus) && focus.split(/\s+/).length<=6 &&
     !unsafeVoice(focus) && !uncitedClaim(focus) && !barePolarity(focus)){
    return fr ? "Je ne peux pas confirmer ce point (« "+focus+" »)." :
      "I can’t verify this part of your question (“"+focus+"”).";
  }
  return messages.unknown[fr?1:0];
}

type Checked = {
  text:string;
  excerpts:Map<string,string[]>;
  path:"direct"|"scored-paraphrase"|"extractive";
  reason:Reason;
};

// A failed group never contributes text, citations or arithmetic state.
// Only a completely assembled answer can reach either transport.
export function checkedReply(input:LlmGenerationInput, sink?:Sink, score:ScoreSupport=scoreSupport) {
  const pool = new Map([...input.evidence,...input.chronology].map(({chunk})=>[chunk.id,chunk]));
  const visitor = visitorStatements(input);
  const numbers = quantities(visitor);
  return {async finish(json:string):Promise<LlmAnswer> {
    const {groups,brief,language,labels,followUps}=decode(json);
    const turns=[...new Set(brief.activeTurns)].sort((a,b)=>a-b);
    if(!groups.length || groups.some(g=>!g.parts.length) || groups.flatMap(g=>g.parts).length>8 ||
       labels.length>32 || brief.activeTurns.length>32 || !turns.includes(input.turn) ||
       turns.some(t=>!visitor.has(t)) || brief.activeNumbers.length>32 ||
       (brief.maxWords!==null && brief.maxWords<1))throw new ReplyError("brief");
    const active=new Map<string,number>();
    for(const id of brief.activeNumbers){
      const number=numbers.get(id);
      if(!number || !turns.includes(number.turn))throw new ReplyError("numbers");
      active.set(id,number.value);
    }
    const fr=language==="fr";
    const local=(key:keyof typeof messages)=>messages[key][fr?1:0];
    const review:GroundingResult={excerpts:new Map(),decisions:[],checks:[],path:"direct"};
    const constraints=new Set([input.turn]);
    const corrected=new Set<number>();
    for(const label of [...input.journal.labels??[],...labels]){
      if(!turns.includes(label.turn))continue;
      if(["correction","exclusion","requirement"].includes(label.kind))constraints.add(label.turn);
      if(label.kind==="correction")corrected.add(label.turn);
    }
    const contradicts=async (premise:string,claim:string)=>
      ((await score(premise,claim))?.contradiction??0)>=0.95;

    async function check(group:Group,focus:string|null):Promise<Checked|Reason>{
      const {scope,parts}=group;
      const excerpts=new Map<string,string[]>();
      const rendered=new Set<string>();
      const equations:Calculation[]=[];
      const free:string[]=[];
      const operandTurns=new Set<number>();
      let usedResult=false;
      let path:Checked["path"]="direct";
      // Closed speech acts cannot carry generated side claims or citations.
      if(scope==="introduction" || scope==="limitation"){
        const first=parts[0];
        if(first.sourceId!==null || first.sentence!==null)return "source";
        if(scope==="introduction" && (first.kind==="identity" || first.kind==="greeting"))
          return {text:local(first.kind),excerpts,path,reason:"localized"};
        if(scope==="limitation" && first.kind==="limitation"){
          if(first.text==="unknown")return {text:gapText(focus,fr),excerpts,path,reason:"unknown"};
          if(first.text==="action" || first.text==="privacy")
            return {text:local(first.text),excerpts,path,reason:"localized"};
        }
        return "scope";
      }
      for(const p of parts){
        let text=p.text.trim();
        if(text.length>2000)return "length";
        if(p.visitorTurns.length>32 || p.visitorTurns.some(t=>!turns.includes(t)))return "turn";
        if(p.kind==="portfolio"){
          if(scope==="clarification")return "scope";
          const chunk=p.sourceId && pool.get(p.sourceId);
          if(!chunk)return "source";
          if(scope==="fact" && (chunk.sourceType==="project" || chunk.sourceType==="case-study"))return "scope";
          const statement=p.sentence && publishedSentences(chunk)[p.sentence-1]?.text;
          if(!statement || !text)return "sentence";
          if(unsafeVoice(text) || barePolarity(text))return "voice";
          const exact=text===statement;
          const firstPerson=/\b(?:I|my|we|our|je|mes|nous)\b|\bj[’']/iu.test(text);
          if(exact && language==="en"){
            if(firstPerson){
              text="The "+chunk.title+" record says “"+statement+"”";
              path="extractive";
            }
          }else{
            if(firstPerson || changedOwner(statement,text))return "attribution";
            if(strongerStatus(statement,text))return "status";
            const issues=checkClaims(text,[{...chunk,text:statement}]);
            if(issues.length || await measurementMismatch(statement,text,language,score)){
              review.checks.push(...issues);
              return "measurement";
            }
            const premise=[chunk.title,chunk.section,chunk.academic?"Academic work":"",statement].filter(Boolean).join(". ");
            const scores=await score(premise,text);
            if(!scores)return "unscored";
            if(scores.entailment<0.95)return "unsupported";
            if(path==="direct")path="scored-paraphrase";
          }
          remember(excerpts,chunk.id,statement);
        }else{
          if(p.sourceId!==null || p.sentence!==null)return "source";
          if(scope!=="advice" && scope!=="clarification")return "scope";
          const allowed=new Map([...active].filter(([id])=>p.visitorTurns.includes(numbers.get(id)!.turn)));
          if(scope==="advice" && p.kind==="calculation"){
            if(!p.visitorTurns.length || free.length)return "calculation";
            const calculation=calculate(text,allowed,fr);
            if(!calculation)return "calculation";
            for(const token of text.split(/\s+/)){
              const number=numbers.get(token);
              if(number)operandTurns.add(number.turn);
            }
            equations.push(calculation);
            if(brief.compact)continue;
            text=calculation.equation;
          }else{
            if(!text || uncitedClaim(text) || barePolarity(text))return "assertion";
            if(scope==="clarification" && p.kind==="conversation"){
              if(parts.length!==1 || !questionForm(text))return "question";
            }else if(scope==="advice" && p.kind==="proposal"){
              if(!p.visitorTurns.includes(input.turn))return "turn";
              if(!adviceFrame.test(text) || /[;\n]|[.!?]\s+\S/u.test(text))return "assertion";
              const expanded=expandAmounts(text,allowed,equations,fr);
              if(/\{\{r\d+\}\}/.test(text))usedResult=true;
              if(!expanded)return "calculation";
              for(const [,id] of text.matchAll(/\{\{(t\d+n\d+)\}\}/g)){
                operandTurns.add(numbers.get(id)!.turn);
              }
              text=expanded;
              for(const turn of constraints){
                const premise=visitor.get(turn)!;
                if(await contradicts(premise,text) ||
                   (constraints.size>1 && await contradicts(premise,text.replace(adviceFrame,""))))return "contradiction";
              }
              if(constraints.size===1 && turns.length>1 &&
                 await contradicts(turns.map(t=>visitor.get(t)).join("\n"),text))return "contradiction";
            }else return "scope";
            free.push(text);
            if(unsafeVoice(free.join(" ")) || uncitedClaim(free.join(" ")) ||
               await contradicts("I am an AI guide, not Alexandre. I cannot act externally or guarantee outcomes, security or privacy.",text))return "voice";
          }
        }
        rendered.add(text);
      }
      for(const turn of corrected){
        if(!operandTurns.has(turn) && [...operandTurns].some(t=>t<turn) &&
           [...numbers.values()].some(n=>n.turn===turn))return "correction";
      }
      if(brief.compact && equations.length && !usedResult){
        if(free.length)return "calculation";
        rendered.add(equations.at(-1)!.equation);
      }
      if(!rendered.size)return "empty";
      return {text:[...rendered].join("\n\n"),excerpts,path,reason:"verified"};
    }

    const spans=focuses(groups,input.question);
    const independent=groups.length===1 || spans.every(Boolean);
    const outcomes:(Checked|Reason)[]=[];
    for(const [i,g] of groups.entries()){
      outcomes.push(await check(g,spans[i]));
    }
    const failed=outcomes.some(x=>typeof x==="string");
    const mixed=failed || outcomes.some(x=>typeof x!=="string" && x.reason==="unknown");
    const decisions=review.decisions;
    const visible:string[]=[];
    const free:string[]=[];
    let released=0;
    for(const [i,item] of outcomes.entries()){
      // Never salvage a recommendation, comparison or calculation after
      // losing another part. Its premise might have been the failed group.
      const dependent=groups.length>1 && (!independent ||
        (mixed && (groups[i].scope==="advice" || groups[i].scope==="clarification")));
      if(typeof item==="string" || dependent){
        decisions.push({group:i+1,reason:typeof item==="string"?item:"dependency",outcome:"gap"});
        visible.push(gapText(spans[i],fr));
        continue;
      }
      const gap=item.reason==="unknown";
      decisions.push({group:i+1,reason:item.reason,outcome:gap?"gap":"released"});
      if(!gap)released++;
      visible.push(item.text);
      if(groups[i].scope==="advice" || groups[i].scope==="clarification")free.push(item.text);
      if(item.path==="extractive" || review.path==="direct")review.path=item.path;
      for(const [id,lines] of item.excerpts){
        for(const line of lines)remember(review.excerpts,id,line);
      }
    }

    let answer=[...new Set(visible)].join("\n\n");
    const tooLong=(text:string)=>text.length>2000 ||
      (brief.maxWords!==null && text.split(/\s+/).length>brief.maxWords);
    const reason=tooLong(answer)?"limit":
      unsafeVoice(answer.replace(/\s+/g," ")) || uncitedClaim(free.join(" "))?"voice":
      !independent?"dependency":undefined;
    if(reason || (!released && decisions.some(d=>d.reason!=="unknown"))){
      if(reason)decisions.push({group:0,reason,outcome:"withheld"});
      for(const d of decisions)d.outcome="withheld";
      review.path="withheld";
      review.excerpts.clear();
      answer=gapText(groups.length===1?spans[0]:null,fr);
      if(tooLong(answer))answer=fr?"Incertain.":"Unconfirmed.";
    }else if(mixed && released){
      review.path="partial";
    }
    const limited=review.path==="withheld" || mixed;
    const suggestions=limited || brief.compact || !review.excerpts.size ||
      !groups.every(g=>g.scope==="example" || g.scope==="advice") ? [] :
      [...new Set(followUps)].filter(s=>s.length<=180 && questionForm(s) &&
        !unsafeVoice(s) && !uncitedClaim(s) && !barePolarity(s)).slice(0,2);
    await sink?.(answer);
    return {
      answer,language,citationIds:[...review.excerpts.keys()],grounding:review,labels,
      confidence:limited?"low":undefined,followUps:suggestions
    };
  }};
}

import { z } from "zod";
import { scoreSupport, type CorpusChunk, type ScoreSupport } from "@portfolio/interview-core";
import { LabelKind } from "../schemas.js";
import { checkClaims } from "./grounding.js";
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
  parts:z.array(Part),
  labels:z.array(z.strictObject({turn:z.number().int(),kind:LabelKind})),
  followUps:z.array(z.string())
});
type Sink = (text:string) => void | Promise<void>;
export type GroundingResult = {
  checks:string[];
  excerpts:Map<string,string[]>;
  related:Map<string,string[]>;
  path:"direct"|"scored-paraphrase"|"extractive"|"withheld";
};

const segmenter = new Intl.Segmenter("en", {granularity:"sentence"});
export function publishedSentences(record:CorpusChunk) {
  return Array.from(segmenter.segment(record.text), ({segment},i) => ({
    number:i+1, text:segment.trim()
  }));
}

// Server-owned speech acts have no free-text assertion channel.
const messages = {
  identity:["I’m AI-lexandre, an AI guide to Alexandre’s portfolio.","Je suis AI-lexandre, le guide IA du portfolio d’Alexandre."],
  greeting:["Hello! What would you like to explore?","Bonjour ! Que souhaitez-vous découvrir ?"],
  unknown:["The published material doesn’t confirm that.","Les sources publiées ne le confirment pas."],
  action:["I can’t perform external actions.","Je ne peux pas effectuer d’actions externes."],
  privacy:["I can’t guarantee confidentiality.","Je ne peux pas garantir la confidentialité."],
  uncertain:["I can’t verify that answer.","Je ne peux pas vérifier cette réponse."]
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
  return /(?:^|[.!?;,:]\s*|\b(?:that|because|que|car|and|et) )(?:alexandre|he|she|il|elle)\b(?!'s)/iu.test(clean) ||
    /\b(?:i|we) (?:have |had |was |were |am |are |did |\w+ed\b)|\b(?:i've|we've|j'ai|je suis|nous avons|nous sommes)\b/iu.test(clean);
}

function remember(map:Map<string,string[]>,id:string,statement:string){
  const values=map.get(id)??[];
  if(!values.includes(statement))values.push(statement);
  map.set(id,values);
}

// Validate the entire semantic unit before emitting any SSE text. A later
// qualification, invalid source or failed stream can invalidate its opening.
export function checkedReply(input:LlmGenerationInput, sink?:Sink, score:ScoreSupport=scoreSupport) {
  const pool = new Map([...input.evidence,...input.chronology].map(({chunk})=>[chunk.id,chunk]));
  const visitor = visitorStatements(input);
  const numbers = quantities(visitor);
  return {async finish(json:string):Promise<LlmAnswer> {
    if(json.length>64000)throw new Error("Unexpected reply size");
    const {parts,brief,language,labels,followUps}=Reply.parse(JSON.parse(json));
    const turns=[...new Set(brief.activeTurns)].sort((a,b)=>a-b);
    if(!parts.length || parts.length>8 || labels.length>32 || brief.activeTurns.length>32 ||
       !turns.includes(input.turn)||turns.some(t=>!visitor.has(t)) || brief.activeNumbers.length>32 ||
       (brief.maxWords!==null && brief.maxWords<1))throw new Error("Invalid structured response");
    const active=new Map<string,number>();
    for(const id of brief.activeNumbers){
      const number=numbers.get(id);
      if(!number || !turns.includes(number.turn))throw new Error("Invalid active number");
      active.set(id,number.value);
    }
    const fr=language==="fr";
    const local=(key:keyof typeof messages)=>messages[key][fr?1:0];
    const review:GroundingResult={excerpts:new Map(),related:new Map(),checks:[],path:"direct"};
    const prior=new Set(input.history.filter(m=>m.role==="assistant").flatMap(m=>m.content.split(/\n+/).map(s=>s.trim())));
    const rendered=new Set<string>();
    const equations:Calculation[]=[];
    let usedResult=false;
    const free:string[]=[];
    const constraints=new Set([input.turn]);
    const corrected=new Set<number>();
    for(const label of [...input.journal.labels??[],...labels]){
      if(!turns.includes(label.turn))continue;
      if(["correction","exclusion","requirement"].includes(label.kind))constraints.add(label.turn);
      if(label.kind==="correction")corrected.add(label.turn);
    }
    const contradicts=async (premise:string,claim:string)=>
      ((await score(premise,claim))?.contradiction??0)>=0.95;

    // If a numeric correction touches a retained earlier turn, do not
    // silently compute entirely from the pre-correction values.
    const operandTurns=new Set<number>();
    async function render():Promise<boolean>{
      for(const p of parts){
        let text=p.text.trim();
        if(text.length>2000 || p.visitorTurns.length>32 || p.visitorTurns.some(t=>!turns.includes(t)))return false;
        if(p.kind==="portfolio"){
          const chunk=p.sourceId && pool.get(p.sourceId);
          if(!chunk || !p.sentence || !text || unsafeVoice(text))return false;
          const statement=publishedSentences(chunk)[p.sentence-1]?.text;
          if(!statement)return false;
          const exact=text===statement;
          const issues=checkClaims(text,[{...chunk,text:statement}]);
          const premise=[chunk.title,chunk.section,chunk.academic?"Academic work":"",statement].filter(Boolean).join(". ");
          const firstPerson=/\b(?:I|my|we|our|je|mes|nous)\b|\bj[’']/iu.test(text);
          const supported=!firstPerson && (exact ? language==="en" :
            !issues.length && ((await score(premise,text))?.entailment??0)>=0.95);
          if(supported){
            if(!exact && review.path==="direct")review.path="scored-paraphrase";
          }else{
            review.checks.push(...issues);
            text="The "+chunk.title+" record says “"+statement+"”";
            if(language!=="en" || brief.compact || statement.length>240 || prior.has(text) || unsafeVoice(statement)){
              remember(review.related,chunk.id,statement);
              continue;
            }
            review.path="extractive";
          }
          remember(review.excerpts,chunk.id,statement);
        }else{
          if(p.sourceId!==null || p.sentence!==null)return false;
          const allowed=new Map([...active].filter(([id])=>p.visitorTurns.includes(numbers.get(id)!.turn)));
          if(p.kind==="identity" || p.kind==="greeting")text=local(p.kind);
          else if(p.kind==="limitation"){
            if(text!=="unknown" && text!=="privacy" && text!=="action")return false;
            text=local(text);
          }else if(p.kind==="calculation"){
            if(!p.visitorTurns.length || free.length)return false;
            const calculation=calculate(text,allowed,fr);
            if(!calculation)return false;
            for(const token of text.split(/\s+/)){
              const number=numbers.get(token);
              if(number)operandTurns.add(number.turn);
            }
            equations.push(calculation);
            if(brief.compact)continue;
            text=calculation.equation;
          }else{
            if(!text || uncitedClaim(text))return false;
            if(p.kind==="conversation"){
              if(!/^[^.!?]+\?$/u.test(text))return false;
            }else{
              if(!p.visitorTurns.includes(input.turn))return false;
              const expanded=expandAmounts(text,allowed,equations,fr);
              if(/\{\{r\d+\}\}/.test(text))usedResult=true;
              if(!expanded)return false;
              text=expanded;
              // Check active corrections separately. Combining competing
              // visitor statements can mask a contradiction or reverse it.
              for(const turn of constraints){
                if(await contradicts(visitor.get(turn)!,text))return false;
              }
              if(constraints.size===1 && turns.length>1 &&
                 await contradicts(turns.map(t=>visitor.get(t)).join("\n"),text))return false;
            }
            free.push(text);
            if(unsafeVoice(free.join(" ")) || uncitedClaim(free.join(" ")) ||
               await contradicts("I am an AI guide, not Alexandre. I cannot act externally or guarantee outcomes, security or privacy.",text))return false;
          }
        }
        rendered.add(text);
      }
      for(const turn of corrected){
        if(!operandTurns.has(turn) && [...operandTurns].some(t=>t<turn) &&
           [...numbers.values()].some(n=>n.turn===turn))return false;
      }
      if(brief.compact && equations.length && !usedResult){
        if(free.length)return false;
        rendered.add(equations.at(-1)!.equation);
      }
      return rendered.size>0;
    }

    const valid=await render();
    let answer=[...rendered].join("\n\n");
    if(!valid || answer.length>2000 || (brief.maxWords && answer.split(/\s+/).length>brief.maxWords)){
      review.path="withheld";
      review.checks.push("Could not release a complete checked reply within the requested constraints.");
      review.excerpts.clear();
      answer=local("uncertain");
      if(brief.maxWords && answer.split(/\s+/).length>brief.maxWords)answer=fr?"Incertain.":"Unconfirmed.";
    }
    await sink?.(answer);
    return {
      answer,language,citationIds:[...review.excerpts.keys()],grounding:review,labels,
      confidence:review.path==="withheld"?"low":undefined,
      followUps:review.path==="withheld"||brief.compact?[]:followUps.filter(s=>
        s.trim()&&s.length<=180&&s.endsWith("?")&&!unsafeVoice(s)&&!uncitedClaim(s)).slice(0,2)
    };
  }};
}

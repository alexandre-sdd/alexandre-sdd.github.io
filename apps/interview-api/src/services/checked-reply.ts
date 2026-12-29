import { z } from "zod";
import { scoreSupport, type CorpusChunk, type ScoreSupport } from "@portfolio/interview-core";
import { LabelKind } from "../schemas.js";
import { checkClaims } from "./grounding.js";
import type { LlmAnswer, LlmGenerationInput } from "./interview-service.js";

// Bind the visible wording to its origin, rather than attaching a list of IDs
// to an unrelated free-form answer. The server owns all evidence text.
const Part = z.strictObject({
  kind:z.enum(["portfolio","visitor","proposal","limitation","conversation"]),
  sourceId:z.string().nullable(),
  sentence:z.number().int().nullable(),
  visitorTurns:z.array(z.number().int()),
  text:z.string()
});
export const Reply = z.strictObject({
  language:z.enum(["en","fr","other"]),
  parts:z.array(Part),
  labels:z.array(z.strictObject({turn:z.number().int(),kind:LabelKind})),
  followUps:z.array(z.string())
});
type Part = z.infer<typeof Part>;
type Language = z.infer<typeof Reply>["language"];
type Sink = (text:string) => void | Promise<void>;
export type GroundingResult = {
  checks:string[];
  excerpts:Map<string,string[]>;
  path:"direct"|"scored-paraphrase"|"extractive"|"withheld";
};

const segmenter = new Intl.Segmenter("en", {granularity:"sentence"});
export function publishedSentences(record:CorpusChunk) {
  return Array.from(segmenter.segment(record.text), ({segment},i) => ({
    number:i+1, text:segment.trim()
  }));
}

function visitorStatements(input:LlmGenerationInput) {
  const turns = new Map(input.journal.earlier.map(x => [x.turn,x.text]));
  const first = input.turn - input.history.length/2;
  for (const [i,m] of input.history.entries()) {
    if (m.role === "user") turns.set(first + Math.floor(i/2),m.content);
  }
  turns.set(input.turn,input.question);
  return turns;
}

// Walk only the leading parts array. Never forward JSON fragments, support
// fields or labels to the chat. The final complete object must match the prefix.
function completeParts(json:string) {
  const head = /^\s*\{\s*"language"\s*:\s*"(en|fr|other)"\s*,\s*"parts"\s*:\s*\[/.exec(json);
  if (!head) return;
  const parts:Part[] = [];
  let depth=0, start=0, string=false, escaped=false;
  for (let i=head[0].length; i<json.length; i++) {
    const ch=json[i];
    if (string) {
      if (escaped) escaped=false;
      else if (ch==="\\") escaped=true;
      else if (ch==='"') string=false;
    } else if (ch==='"') string=true;
    else if (ch==="{") {
      if (depth===0) start=i;
      depth++;
    } else if (ch==="}") {
      depth--;
      if (depth===0) parts.push(Part.parse(JSON.parse(json.slice(start,i+1))));
    } else if (ch==="]" && depth===0) break;
  }
  return {language:head[1] as Language,parts};
}

export function checkedReply(input:LlmGenerationInput, sink?:Sink, score:ScoreSupport=scoreSupport) {
  const pool = new Map([...input.evidence,...input.chronology].map(({chunk})=>[chunk.id,chunk]));
  const visitor = visitorStatements(input);
  const review:GroundingResult = {excerpts:new Map(),checks:[],path:"direct"};
  let answer="", stopped=false, language:Language|undefined, scanned=0;
  const seen:Part[]=[];
  async function send(text:string) {
    const delta=(answer ? "\n\n" : "")+text;
    if (answer.length+delta.length>2000) throw new Error("Overlong reply");
    answer+=delta;
    await sink?.(delta);
  }
  async function withhold() {
    stopped=true;
    review.path="withheld";
    review.checks.push("A statement could not be tied to the supplied evidence or visitor context.");
    await send(language==="fr"
      ? "Je ne peux pas confirmer ce point avec les éléments disponibles."
      : "I can’t confirm that point from the available information.");
  }
  async function processPart(p:Part) {
    if(stopped)return;
    const text=p.text.trim();
    if (!text || text.length>2000 || p.visitorTurns.length>8 ||
        p.visitorTurns.some(t=>!visitor.has(t))) return withhold();
    if (p.kind!=="portfolio") {
      if (p.sourceId!==null || p.sentence!==null) return withhold();
      // Recommendations must identify the brief they address. Visitor
      // paraphrases must not reverse the words they purport to restate.
      if ((p.kind==="visitor" || p.kind==="proposal") && !p.visitorTurns.length) return withhold();
      if (p.kind==="visitor" || p.kind==="proposal") {
        const relevant = [...new Set(p.visitorTurns)].sort((a,b)=>a-b);
        const premise=relevant.map(t=>visitor.get(t)).join("\n");
        // Test the selected brief, including its latest corrections. Advice
        // can add new information, so a neutral result is not a rejection.
        const support=await score(premise,text);
        if (support && support.contradiction>=0.95) return withhold();
      }
      return send(text);
    }
    const chunk=p.sourceId && pool.get(p.sourceId);
    if (!chunk || !p.sentence || p.sentence<1) return withhold();
    const statement=publishedSentences(chunk)[p.sentence-1]?.text;
    if (!statement) return withhold();
    const entry={...chunk,text:statement};
    const issues=checkClaims(text,[entry]);
    const exact=text===statement;
    const scores=exact || issues.length ? undefined :
      await score([chunk.title,chunk.section,chunk.academic?"Academic work":"",statement].filter(Boolean).join(". "),text);
    const accepted=exact || (scores && scores.entailment>=0.95 && !issues.length);
    // A weak score, a failed quantity/date check or missing model can never
    // release the generated paraphrase. Keep the actual published sentence.
    const excerpts=review.excerpts.get(chunk.id) ?? [];
    const repeated=excerpts.includes(statement);
    if (!repeated) excerpts.push(statement);
    review.excerpts.set(chunk.id,excerpts);
    if (accepted) {
      if (!exact && review.path==="direct") review.path="scored-paraphrase";
      return send(text);
    }
    review.path="extractive";
    review.checks.push(...issues);
    if(repeated)return;
    return send(language==="fr" ? "Pour "+chunk.title+", la fiche indique « "+statement+" »" :
      "The "+chunk.title+" record says “"+statement+"”");
  }

  async function consume(data:{language:Language,parts:Part[]}) {
    if (data.parts.length>8 || (language && language!==data.language) || data.parts.length<seen.length) {
      throw new Error("Invalid reply sequence");
    }
    language=data.language;
    for (const [i,part] of data.parts.entries()) {
      if(i<seen.length){
        if(JSON.stringify(seen[i])!==JSON.stringify(part)) throw new Error("Stream changed");
        continue;
      }
      seen.push(part);
      await processPart(part);
    }
  }
  return {
    async prefix(json:string) {
      if(json.length>64000)throw new Error("Unexpected reply size");
      const boundary=json.indexOf("}",scanned);
      scanned=json.length;
      if(boundary<0)return;
      const parsed=completeParts(json);
      if (parsed) await consume(parsed);
    },
    async finish(json:string):Promise<LlmAnswer> {
      const data=Reply.parse(JSON.parse(json));
      if(!data.parts.length || data.labels.length>32)throw new Error("Invalid structured response");
      await consume(data);
      if(!answer)throw new Error("Empty answer");
      return {
        answer, citationIds:[...review.excerpts.keys()], grounding:review,
        labels:data.labels, confidence:stopped?"low":undefined,
        followUps:stopped?[]:data.followUps.filter(s=>s.trim()&&s.length<=180).slice(0,2)
      };
    }
  };
}

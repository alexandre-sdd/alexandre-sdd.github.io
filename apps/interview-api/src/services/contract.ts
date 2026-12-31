import { z } from "zod";
import type { LlmGenerationInput } from "./interview-service.js";

// Required nullable fields keep the provider schema strict. No model-supplied
// free text other than a validated candidate is part of the public protocol.
const id=z.string().min(1).max(256);
const assertion=z.strictObject({
  quote:z.string().min(1).max(2000),
  kind:z.enum(["history","personal","visitor","proposal","calculation","fiction"]),
  sourceIds:z.array(id).max(8),
  assignmentId:id.nullable(),
  actor:z.enum(["individual","team"]).nullable(),
  turns:z.array(z.number().int().positive()).max(12)
});
export type MaterialClaim=z.infer<typeof assertion>;
const candidate=z.strictObject({
  answer:z.string().trim().min(1).max(2000),
  sources:z.array(id).max(32),
  claims:z.array(assertion).max(16)
});
export type Candidate=z.infer<typeof candidate>;
export const Draft=candidate.extend({alternative:candidate.nullable()});

/** Everything a reply may draw on and cite, the career sheet included. */
export function suppliedRecords(input:LlmGenerationInput) {
  const ranked=[...input.evidence,...input.chronology], seen=new Set(ranked.map(m=>m.chunk.id));
  return [...ranked,...(input.career??[]).filter(m=>!seen.has(m.chunk.id))];
}

export function visitorTurns(input:LlmGenerationInput) {
  const turns=new Map(input.journal.earlier.map(row=>[row.turn,row.text]));
  input.history.forEach((row,i)=>{
    if(row.role==="user")turns.set(input.journal.recentTurns?.[i/2]??input.turn-(input.history.length-i)/2,row.content);
  });
  turns.set(input.turn,input.question);
  return turns;
}

// Annotations are the model's notes about its prose, and it gets them wrong
// often: a paraphrased quote, a missing assignment, a source it forgot to
// list. The prose is checked against the records either way, so a bad note is
// repaired or dropped. It never costs the visitor the answer.
export function repairBindings(input:LlmGenerationInput,c:Candidate):Candidate {
  const turns=visitorTurns(input);
  const records=new Map(suppliedRecords(input).map(({chunk})=>
    [chunk.id,chunk.assignmentId??chunk.projectId??chunk.sourceId]));
  for(const f of input.owner??[])if(f.public)records.set(f.sourceId,f.assignmentId);
  const claims=c.claims.flatMap((claim):MaterialClaim[]=>{
    const {quote,kind}=claim;
    if(!quote.trim()||c.answer.indexOf(quote)<0||c.answer.indexOf(quote)!==c.answer.lastIndexOf(quote))return [];
    const known=claim.sourceIds.filter(id=>records.has(id));
    const visible=claim.turns.filter(t=>turns.has(t));
    if(kind==="visitor")return visible.length?[{...claim,turns:visible,sourceIds:[],assignmentId:null}]:[];
    if(kind!=="history"&&kind!=="personal")return [{...claim,turns:visible,sourceIds:known,assignmentId:null}];
    const assignments=new Set(known.map(id=>records.get(id)!));
    // Still a statement about Alexandre, so it still needs support somewhere.
    if(assignments.size!==1)return [{...claim,turns:visible,sourceIds:known,assignmentId:null,actor:null}];
    return [{...claim,turns:visible,sourceIds:known,assignmentId:[...assignments][0]}];
  });
  return {...c,claims,sources:[...new Set([...c.sources,...claims.flatMap(x=>x.sourceIds)])]};
}

// Unknown unused source IDs can be discarded. An explicit factual binding
// to the wrong assignment, a hidden turn or an ambiguous span cannot.
export function validBindings(input:LlmGenerationInput,c:Candidate) {
  const turns=visitorTurns(input);
  const records=new Map(suppliedRecords(input).map(({chunk})=>
    [chunk.id,chunk.assignmentId??chunk.projectId??chunk.sourceId]));
  for(const f of input.owner??[])if(f.public)records.set(f.sourceId,f.assignmentId);
  return c.claims.every(claim=>{
    const {quote,kind,sourceIds,assignmentId}=claim;
    if(!quote.trim() || c.answer.indexOf(quote)<0 || c.answer.indexOf(quote)!==c.answer.lastIndexOf(quote))return false;
    if(claim.turns.some(t=>!turns.has(t)))return false;
    if(kind==="visitor" && !claim.turns.length)return false;
    if((kind==="history"||kind==="personal") && (!sourceIds.length||!assignmentId))return false;
    return sourceIds.every(id=>c.sources.includes(id)&&records.has(id)&&
      (!assignmentId||records.get(id)===assignmentId));
  });
}

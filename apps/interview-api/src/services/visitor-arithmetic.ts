import type { LlmGenerationInput } from "./interview-service.js";

export function visitorStatements(input:LlmGenerationInput) {
  const turns = new Map(input.journal.earlier.map(x => [x.turn,x.text]));
  const first = input.turn - input.history.length/2;
  for (const [i,m] of input.history.entries()) {
    if (m.role === "user") turns.set(first + Math.floor(i/2),m.content);
  }
  turns.set(input.turn,input.question);
  return turns;
}

// Identify quantities by occurrence, not value. Never concatenate adjacent
// turns, infer a number from an identifier, or guess a locale from the answer.
export function quantities(turns:Map<number,string>){
  const values=new Map<string,{turn:number,raw:string,value:number}>();
  for(const [turn,text] of turns){
    let index=0;
    for(const [raw] of text.matchAll(/(?<![\p{L}\d_.,−+-])[−+-]?\d+(?:[.,\u00a0\u202f ]\d+)*(?![\p{L}\d_]|[-−+]\d)/gu)){
      const signed=raw.replace("−","-").replace(/^\+/,"");
      let normal:string;
      if(/^-?\d{1,3}(?:,\d{3}){2,}$/.test(signed) || /^-?\d{1,3}(?:,\d{3})+\.\d+$/.test(signed)){
        normal=signed.replaceAll(",","");
      }else if(/^-?\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d+)?$/.test(signed)){
        normal=signed.replace(/\s/g,"").replace(",",".");
      }else{
        // A single separator before three digits could be decimal or grouping.
        if(!/^-?\d+(?:[.,]\d+)?$/.test(signed)||/^-?[1-9]\d{0,2}[.,]\d{3}$/.test(signed))continue;
        normal=signed.replace(",",".");
      }
      const value=Number(normal);
      if(!Number.isFinite(value)||Math.abs(value)>Number.MAX_SAFE_INTEGER)continue;
      values.set("t"+turn+"n"+(++index),{turn,raw,value});
      if(values.size===128)return values;
    }
  }
  return values;
}

export type Calculation={equation:string,result:string};
export function calculate(expression:string,operands:Map<string,number>,fr:boolean):Calculation|undefined {
  const stack:{value:number,display:string}[]=[];
  const tokens=expression.trim().split(/\s+/);
  if(tokens.length>31 || tokens.length<3 || !tokens.some(t=>operands.has(t)))return;
  const format=(n:number)=>String(n).replace(".",fr?",":".");
  for(const token of tokens){
    const number=operands.get(token)??(token==="1"||token==="100"?Number(token):undefined);
    if(number!==undefined)stack.push({value:number,display:format(number)});
    else {
      const b=stack.pop(),a=stack.pop();
      if(!a||!b||!["+", "-", "*", "/"].includes(token))return;
      const value=token==="+"?a.value+b.value:token==="-"?a.value-b.value:token==="*"?a.value*b.value:a.value/b.value;
      if(!Number.isFinite(value)||Math.abs(value)>Number.MAX_SAFE_INTEGER)return;
      stack.push({value,display:"("+a.display+" "+token+" "+b.display+")"});
    }
  }
  if(stack.length!==1)return;
  const {value,display}=stack[0];
  const rounded=Number(value.toPrecision(12));
  const result=format(rounded);
  return {result,equation:display.slice(1,-1)+(rounded===value?" = ":" ≈ ")+result};
}

// A proposal cannot silently replace a checked result with a different
// literal. References outside the active inputs or prior results fail closed.
export function expandAmounts(text:string,active:Map<string,number>,results:Calculation[],fr:boolean){
  if(/[+−-]\s*\p{Sc}?\s*\{\{|[\p{L}_}]\{\{|\}\}[\p{L}_{]|\}\}[., ]*\{\{/u.test(text))return;
  if(/\p{N}/u.test(text.replace(/\{\{(?:t\d+n\d+|r\d+)\}\}/g,"")))return;
  let invalid=false;
  const expanded=text.replace(/\{\{(t\d+n\d+|r\d+)\}\}/g,(_,key:string)=>{
    const value=key.startsWith("r")?results[Number(key.slice(1))-1]?.result:
      active.has(key)?String(active.get(key)).replace(".",fr?",":"."):undefined;
    if(value===undefined)invalid=true;
    return value??"";
  });
  if(!invalid&&!/[{}]/.test(expanded))return expanded;
}

import type { CorpusChunk, RetrievalMatch, ScoreSupport } from "@portfolio/interview-core";

// A check is a reason for human review, never a proof of entailment. Limit
// comparisons to the selected source set. Derived differences are allowed
// only between two readings in the same record, with matching units.
function normalized(text: string) {
  return text.toLowerCase().replace(/(\d)\s*(?:per\s*cent|pour\s*cent)\b/g,"$1%").replace(/(\d)[, \u00a0\u202f](?=\d{3}\b)/g,"$1")
    .replace(/(\d),(?=\d)/g,"$1.").replace(/(\d)\s+(?=%|km\b|ms\b|kg\b)/g,"$1");
}
const quantity = /(?<![\p{L}\d.])(?:\d+(?:\.\d+)?(?:%|km\b|ms\b|kg\b|\/\d+\b|:\d\d\b)|\d{2,}(?:\.\d+)?\b)/gu;
const months = /\b(jan|janv|feb|fév|mar|apr|avr|may|mai|jun|juin|jul|juil|aug|aoû|sep|oct|nov|dec|déc)\p{L}*\.?\s+([12]\d{3})\b/gu;
function expandScale(s:string) {
  const scale: Record<string,number> = {k:1e3,m:1e6,b:1e9,thousand:1e3,mille:1e3,million:1e6,billion:1e9,milliard:1e9};
  return s.replace(/\b(\d+(?:\.\d+)?)\s*(thousands?|mille|millions?|billions?|milliards?|k|m|b)\b/g,
    (_,n:string,u:string) => String(+n * scale[u.replace(/s$/,"")]));
}
function values(s: string) {
  const text = expandScale(s);
  const dates = Array.from(text.matchAll(months), ([,m,y]) => {
    const aliases: Record<string,string> = {janv:"jan",fév:"feb",avr:"apr",mai:"may",juin:"jun",juil:"jul",aoû:"aug",déc:"dec"};
    return (aliases[m] ?? m) + y;
  });
  return [...dates,...text.match(quantity) ?? []];
}
const delta = /\bfrom (\d+(?:\.\d+)?)(km|ms|kg|%) to (\d+(?:\.\d+)?)\2(?=\W|$)/g;

// A matching scalar alone says nothing about what was counted. Bind each
// occurrence to a short noun phrase and any explicit denominator, leaving
// the full proposition (including modifiers) to the sentence verifier.
const reading = /(?<![\p{L}\d_.])(\p{Sc}\s*)?([−-]?\d+(?:\.\d+)?)(%|\p{Sc}|\/\d+|:\d\d)?/gu;
const boundary = /[.;:!?]|\b(?:and|or|but|of|to|on|in|over|for|from|across|with|at|by|out|were|are|was|is|had|have|has|et|ou|mais|sur|avec|pour|dans|en|ont|sont)\b/u;
const period = /(?:\b(?:per|par|each|every|a|an|chaque)\s+|\/\s*)(second|seconde|minute|hour|heure|day|jour|week|semaine|month|mois|quarter|trimestre|year|an|année|hr|h|min|sec|s)s?(?!\p{L})/u;
const frenchFrequencies: Record<string,string> = {
  quotidien:"daily", mensuel:"monthly", hebdomadaire:"weekly", annuel:"yearly", trimestriel:"quarterly"
};
const frequencyWord=/^(?:hourly|daily|weekly|monthly|quarterly|annually|yearly)$/;
const periods:Record<string,string> = {
  s:"second", sec:"second", min:"minute", hr:"hour", h:"hour", seconde:"second", heure:"hour", jour:"day", semaine:"week", mois:"month",
  trimestre:"quarter", an:"year", année:"year", hourly:"hour", daily:"day",
  weekly:"week", monthly:"month", quarterly:"quarter", annually:"year", yearly:"year"
};

function measurements(raw:string, french:boolean) {
  const text=expandScale(normalized(raw.replace(/[*_]/g,"")))
    .replace(/\b(quotidien|mensuel|hebdomadaire|annuel|trimestriel)(?:le|ne|s|les|nes)?\b/g,(_,unit:string)=>frenchFrequencies[unit]);
  const matches=[...text.matchAll(reading)];
  return matches.map(([token,currency,value,symbol],i)=>{
    const start=matches[i].index!;
    const after=text.slice(start+token.length,matches[i+1]?.index).replace(/^\+?\s*/,"");
    const phrase=after.split(boundary,1)[0].replace(/^de\s+|^d['’]/u,"");
    const rate=period.exec(phrase);
    const words=phrase.slice(0,rate?.index).replace(/^(daily|monthly|weekly|yearly), /,"$1 ")
      .split(",",1)[0].match(/\p{L}+(?:-\p{L}+)*/gu)?.slice(0,6)??[];
    const adverb=!french && words.length>1 && frequencyWord.test(words.at(-1)!)
      ? words.pop() : undefined;
    const time=rate?.[1]??adverb??"";
    // English count nouns usually end the phrase, French ones tend to
    // precede their modifiers. Skip bare calendar years and numeric IDs.
    const head=french ? words[0] : words.filter(w=>w.endsWith("s")).at(-1)??words[0];
    const year=/^[12]\d{3}$/.test(value) &&
      /\b(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|fév|avr|mai|juin|juil|aoû|déc)\p{L}*\.?|in|en)\s+$/u.test(text.slice(0,start));
    const unit=currency?.trim()??symbol??after.match(/^\p{Sc}/u)?.[0]??(year||!head?"":head);
    const modifier=words.find(w=>frequencyWord.test(w));
    const frequency=modifier ? periods[modifier] : "";
    const before=text.slice(0,start);
    const lower=text[start+token.length]==="+" ||
      /(?:more than|over|at least|plus de|au moins)\s+$/.test(before);
    const upper=/(?:less than|fewer than|under|at most|moins de|au plus)\s+$/.test(before);
    const qualifiers=words.slice(0,words.indexOf(head)).filter(w=>w.length>2 && !frequencyWord.test(w));
    return {value:value.replace("−","-"),unit,time:periods[time]??time,frequency,lower,upper,qualifiers};
  });
}

export async function measurementMismatch(statement:string,claim:string,language:string,score:ScoreSupport,sourceLanguage="en"):Promise<boolean>{
  if(statement===claim || !/\d/.test(claim))return false;
  const source=measurements(statement,sourceLanguage==="fr");
  for(const [,a,unit,b] of normalized(statement).matchAll(delta)){
    if(unit!=="%")source.push({value:String(Number(Math.abs(Number(a)-Number(b)).toFixed(5))),unit,time:"",frequency:"",lower:false,upper:false,qualifiers:[]});
  }
  let translations=0;
  for(const {value,unit,time,frequency,lower,upper,qualifiers} of measurements(claim,language==="fr")){
    const candidates=source.filter(x=>x.value===value && x.time===time && (!frequency || x.frequency===frequency));
    if(candidates.some(x=>x.unit===unit && !(x.lower&&upper || x.upper&&lower) &&
        (!x.qualifiers.length || qualifiers.every(w=>x.qualifiers.includes(w)))))continue;
    if(language!=="fr" || sourceLanguage==="fr" || !/^\p{L}/u.test(unit))return true;
    // Remove the shared numeral so it cannot dominate entailment. Reverse
    // the comparison too: a broader category is not an equivalent unit.
    let translated=false;
    for(const x of candidates){
      if(!/^\p{L}/u.test(x.unit) || translations>=4)continue;
      translations++;
      const en="The count measures "+x.unit+".";
      const fr="Le nombre mesure des "+unit+".";
      if(((await score(en,fr))?.entailment??0)>=.95 && ((await score(fr,en))?.entailment??0)>=.95){
        translated=true;
        break;
      }
    }
    if(!translated)return true;
  }
  return false;
}

export function checkClaims(answer: string, cited: Pick<CorpusChunk,"text"|"title"|"sourceType">[], invalidReferences = false) {
  const issues: string[] = [];
  if (invalidReferences) issues.push("The response referred to a source outside the supplied evidence.");
  const observed = new Set<string>();
  for (const chunk of cited) {
    const text = normalized(chunk.title + " " + chunk.text);
    for (const value of values(text)) observed.add(value);
    for (const [,a,unit,b] of text.matchAll(delta)) {
      if (unit !== "%") observed.add(Number(Math.abs(Number(b) - Number(a)).toFixed(5)) + unit);
    }
  }
  if (values(normalized(answer)).some(value => !observed.has(value))) {
    issues.push("A measurement, date or score could not be matched to the cited records.");
  }
  if (/^(yes|oui)\b/i.test(answer) && /\b(?:so it did not|so it didn’t|donc non|en fait non)\b/i.test(answer)) {
    issues.push("The opening and conclusion may disagree.");
  }
  if (cited.some(c => c.sourceType === "education" && /\bexpected\b/i.test(c.text)) &&
      /\b(?:i (?:have |already )?graduated|i earned (?:my|a) degree|j[’']ai (?:obtenu|décroché) mon diplôme)\b/iu.test(answer)) {
    issues.push("An expected date alone cannot verify completion. Check the education entry.");
  }
  return issues;
}

export function citation({chunk}: RetrievalMatch) {
  const {id, title, sourceType, section, publicUrl, citationLabel, projectId, text} = chunk;
  return {id, title, sourceType, section, publicUrl, citationLabel, projectId,
    excerpt: text.length > 220 ? text.slice(0,217).trim() + "…" : text};
}

// A short canonical chronology is available even when a follow-up retrieves
// only technical evidence. Exclude learning notes and coursework subsections.
export function timeline(chunks: CorpusChunk[]): RetrievalMatch[] {
  return chunks.filter(chunk => chunk.sourceType === "overview" ||
    /^(education|experience):[^:]+$/.test(chunk.id)).map(chunk => ({
      chunk, score: 0, reasons: ["Published profile and chronology"]
    }));
}

// Validate explicit binary equalities only. A partial match in a chain,
// percentage or parenthesized expression would change the calculation.
export function incorrectEquality(answer:string) {
  const pattern=/(?<![\d.,+−*/×÷=()-])\b(\d+(?:[.,]\d+)?)\s*([+−*/×÷-])\s*(\d+(?:[.,]\d+)?)\s*=\s*(-?\d+(?:[.,]\d+)?)\b(?![.,]\d|\s*[%+−*/×÷=-])/gu;
  for(const match of answer.matchAll(pattern)){
    if(/[\d+−*/×÷=-]\s*$/.test(answer.slice(0,match.index)))continue;
    const [a,b,c]=[match[1],match[3],match[4]].map(n=>Number(n.replace(",",".")));
    const expected=match[2]==="+"?a+b:/[-−]/.test(match[2])?a-b:/[×*]/.test(match[2])?a*b:a/b;
    if(!Number.isFinite(expected)||Math.abs(expected-c)>1e-8*Math.max(1,Math.abs(expected)))return true;
  }
  return false;
}

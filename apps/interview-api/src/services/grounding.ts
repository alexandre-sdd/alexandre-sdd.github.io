import type { CorpusChunk, RetrievalMatch } from "@portfolio/interview-core";

// A check is a reason for human review, never a proof of entailment. Limit
// comparisons to the selected source set. Derived differences are allowed
// only between two readings in the same record, with matching units.
function normalized(text: string) {
  return text.toLowerCase().replace(/(\d)[,\u00a0\u202f](?=\d{3}\b)/g,"$1")
    .replace(/(\d),(?=\d)/g,"$1.").replace(/(\d)\s+(?=%|km\b|ms\b|kg\b)/g,"$1");
}
const quantity = /(?<![\p{L}\d.])(?:\d+(?:\.\d+)?(?:%|km\b|ms\b|kg\b|\/\d+\b|:\d\d\b)|\d{2,}(?:\.\d+)?\b)/gu;
const months = /\b(jan|janv|feb|fév|mar|apr|avr|may|mai|jun|juin|jul|juil|aug|aoû|sep|oct|nov|dec|déc)\p{L}*\.?\s+([12]\d{3})\b/gu;
function values(s: string) {
  const scale: Record<string,number> = {k:1e3,m:1e6,b:1e9,thousand:1e3,million:1e6,billion:1e9};
  const text = s.replace(/\b(\d+(?:\.\d+)?)\s*(thousand|million|billion|k|m|b)\b/g,
    (_,n:string,u:string) => String(+n * scale[u]));
  const dates = Array.from(text.matchAll(months), ([,m,y]) => {
    const aliases: Record<string,string> = {janv:"jan",fév:"feb",avr:"apr",mai:"may",juin:"jun",juil:"jul",aoû:"aug",déc:"dec"};
    return (aliases[m] ?? m) + y;
  });
  return [...dates,...text.match(quantity) ?? []];
}
const delta = /\bfrom (\d+(?:\.\d+)?)(km|ms|kg|%) to (\d+(?:\.\d+)?)\2(?=\W|$)/g;
export function checkClaims(answer: string, cited: CorpusChunk[], invalidReferences = false) {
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
    /^(education|experience):\d+$/.test(chunk.id)).map(chunk => ({
      chunk, score: 0, reasons: ["Published profile and chronology"]
    }));
}

// Cost-free checks over published records. No model generations, rewriting
// or fixed interview answers. A warning means the reader should verify.
const measurements=/\bfrom (\d[\d,]*(?:\.\d+)?) *(km|ms|kg|%) to (\d[\d,]*(?:\.\d+)?) *\2(?=\W|$)/gi;
export function deltas(notes){
  return Array.from(notes.matchAll(measurements),([,a,unit,b])=>{
    const value=Number(b.replaceAll(',',''))-Number(a.replaceAll(',',''));
    return 'Observed change '+Number(value.toFixed(5))+' '+(unit==='%'?'percentage points':unit);
  });
}

// Compare terms against each source independently. Facts tied to one project
// must not silently migrate to the other member of a comparison.
export function contrast(scope,question){
  if(scope.length!==2)return [];
  const tokens=question.toLowerCase().replace(/spoken|speech|audio|vocal[e]?/g,'voice').match(/[a-z]{5,}/g)||[];
  const owners=[];
  for(const term of new Set(tokens)){
    if(/^(which|these|those|would|could|about|their|other|there|answers|project|using|actually|before|after|handles|built)$/.test(term))continue;
    const matches=scope.filter(d=>d.facts.some(f=>f.toLowerCase().includes(term)));
    if(matches.length===1)owners.push({term,project:matches[0]});
  }
  return owners.slice(0,4);
}

// Narrow retrieval for “which one?” only when the evidence agrees on
// one owner. Preserve the ordered pair for “former/latter” next turn.
export function resolveComparison(scope,question){
  if(!/\b(?:which (?:one|of|project)|lequel|laquelle)\b/i.test(question))return scope;
  const unique=new Set(contrast(scope,question).map(c=>c.project));
  return unique.size===1?[...unique]:scope;
}

export function reviewClaims(answer,scope){
  if(!scope.length)return [];
  const corpus=scope.flatMap(d=>d.facts).join('\n');
  const issues=[];
  const normalized=s=>s.replace(/(\d),(?=\d{3}\b)/g,'$1').toLowerCase();
  const values=s=>normalized(s).match(/\d+(?:\.\d+)?\s*(?:%|km\b|ms\b|kg\b)/g)?.map(v=>v.replace(/\s/g,''))||[];
  const documented=new Set(values(corpus+' '+deltas(corpus).join(' ')));
  if(values(answer).some(n=>!documented.has(n)))issues.push('A measurement in this answer could not be matched to the published project notes.');
  if(/^(yes|oui)\b/i.test(answer)&&/\b(?:so it did not|so it didn’t|donc non|en fait non)\b/i.test(answer)){
    issues.push('The opening and conclusion may disagree. Check the source before relying on this answer.');
  }
  return issues;
}

// Display and recovery only. Ambiguous fragments inherit the conversation.
// Use word boundaries after accent folding, so French apostrophes count.
const french = new Set("je j tu il elle on nous vous ils elles mon mes ma tes ton vos vous ai as fait avais ses notre pour un une des de du dans la le les au aux en sur pas ou et mais est suis par avec avez quel quels quelles quelle quand comment pourquoi combien que qui peux pouvez dites raconte parle explique exemple disponibilité disponible salaire diplômé diplôme ventes bonjour bonsoir salut coucou merci oui non plus résultats gain ainsi alors ça".normalize("NFD").replace(/\p{M}/gu,"").split(" "));
const english = new Set("i my me we he she you your they our is this that was did has have for in the of with a an on and at or if can could would should what when how why who which tell give any do about example please thanks hi hello yes no more results sales".split(" "));

export function languageOf(text:string, fallback:"en"|"fr"="en"):"en"|"fr" {
  const clean=text.normalize("NFD").toLowerCase().replace(/\p{M}/gu,"");
  const explicit=Array.from(clean.matchAll(/\b(?:in|en) (?:anglais|english|francais|french)(?=\s*(?:$|[?.!,;:]|please\b|maintenant\b|s.il\b))/g)).at(-1)?.[0];
  if(explicit)return /anglais|english/.test(explicit)?"en":"fr";
  let score=0;
  for(const token of clean.match(/[a-z]+/g)??[]) {
    score+=Number(french.has(token))-Number(english.has(token));
  }
  return score>0 || (!score && /[àâçèéêëîïôùûüœ]/iu.test(text))?"fr":score<0?"en":fallback;
}

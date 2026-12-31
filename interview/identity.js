// Service metadata shared by the public client and API. Match only a
// standalone introduction, never a question about a job or an assignment.
const identity = {
  en:'I’m AI-lexandre, an AI guide to Alexandre’s portfolio. I can explain his work and how he approaches problems. Alexandre isn’t typing these replies.',
  fr:'Je suis AI-lexandre, l’IA du portfolio d’Alexandre. Je peux expliquer son parcours et sa façon de résoudre des problèmes. C’est l’IA qui vous répond.'
};
const explanation = {
  en:'I’m here so you can explore Alexandre’s work by asking questions. I use his portfolio and details he’s approved, and I can make mistakes.',
  fr:'Je suis là pour vous permettre de découvrir le travail d’Alexandre en posant des questions. Je m’appuie sur son portfolio et des informations qu’il a validées. Je peux me tromper.'
};
export function assistantIdentity(language) {
  return identity[language];
}
export function identifyAssistant(question, previous) {
  const text=question.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'')
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim()
    .replace(/^(?:hey|hello|hi|bonjour|salut|bonsoir|coucou) /,'');
  if (Object.values(identity).includes(previous) && /^(?:why|why so|pourquoi)$/.test(text)) {
    const language=text==='pourquoi'?'fr':'en';
    return {language,answer:explanation[language]};
  }
  if (/^(?:who (?:are you|am i (?:talking|speaking) to)|what are you|(?:are you|aren t you|is this) (?:not )?(?:ai lexandre|alexandre|(?:an? )?(?:ai|bot|chatbot|human|real person)))$/.test(text))
    return {language:'en',answer:identity.en};
  if (/^(?:qui (?:es tu|etes vous)|(?:tu es|vous etes) qui|(?:es tu|etes vous|tu es|vous etes) (?:ai lexandre|alexandre|une ia|un robot))$/.test(text))
    return {language:'fr',answer:identity.fr};
}

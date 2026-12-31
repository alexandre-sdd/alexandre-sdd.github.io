type Language = "en" | "fr";
export function assistantIdentity(language: Language): string;
export function identifyAssistant(question: string, previous?: string): {language: Language, answer: string} | undefined;

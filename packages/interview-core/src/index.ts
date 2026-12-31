export { buildCorpusFromContent, loadGeneratedCorpus, loadPortfolioContent, writeGeneratedCorpus } from "./corpus.js";
export { DEFAULT_ROLE_ID, ROLE_PRESETS, ROLE_PRESET_MAP, SEEDED_QUESTIONS } from "./presets.js";
export { retrieveEvidence, retrievalMode } from "./retrieval.js";
export type {
  CorpusChunk,
  EvidenceLevel,
  GeneratedCorpus,
  InterviewTurn,
  KnowledgeFact,
  LearningProfile,
  PortfolioContent,
  RetrievalMatch,
  RetrievalOptions,
  RolePreset,
  SeededQuestion,
  SourceKnowledgeNote,
  SourceType
} from "./types.js";
export { scoreSupport, type ScoreSupport, type SupportScores } from "./entailment.js";
export { ownerFacts, portfolioFacts } from "./knowledge.js";

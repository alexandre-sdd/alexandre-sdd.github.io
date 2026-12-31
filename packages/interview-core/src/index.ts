export { buildCorpusFromContent, loadGeneratedCorpus, loadPortfolioContent, writeGeneratedCorpus } from "./corpus.js";
export { DEFAULT_ROLE_ID, ROLE_PRESETS, ROLE_PRESET_MAP, SEEDED_QUESTIONS } from "./presets.js";
export { retrieveEvidence, retrievalMode } from "./retrieval.js";
export { warmUp } from "./warm.js";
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
export { leadWork, ownerFacts, portfolioFacts } from "./knowledge.js";
export { experienceRequest, speakerRequest, openRequest, broadOpener, namedAssignments, aboutSpeaker, studyQuestion, selectContext } from "./context.js";
export { recentWork, career, careerRecords, careerSheet, openingSheet, monthOf, readCareer } from "./career.js";
export type { Career, Position } from "./career.js";

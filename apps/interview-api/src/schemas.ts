import { z } from "zod";
import { privateInput } from "../../../interview/privacy.js";

const publicText = (limit: number) => z.string().min(1).max(limit)
  .refine(text => text.length <= limit && Boolean(text.trim()) && !privateInput(text), "Use the local scheduling controls for private details.");

export const InterviewTurnSchema = z.strictObject({
  role: z.enum(["user", "assistant"]),
  content: publicText(2000)
});

export const LabelKind = z.enum(["objective", "opening", "requirement", "preference", "exclusion", "correction", "question", "audience"]);
const ordinal = z.number().int().positive().max(1_000_000);
const reference = z.string().min(1).max(256);
const label = z.strictObject({turn: ordinal, kind: LabelKind});

// Earlier messages are quotes, never summaries. An inferred label is an index
// into an existing visitor statement. It cannot introduce a new assertion.
const journal = z.strictObject({
  earlier: z.array(z.strictObject({turn: ordinal, text: publicText(2000), unanswered: z.literal(true).optional()})).max(32),
  omitted: z.number().int().min(0).max(999_900),
  references: z.array(reference).max(8),
  // Only present when a public question without a usable reply interrupts
  // the four most recent completed pairs. Never fabricate assistant text.
  recentTurns: z.array(ordinal).max(4).optional(),
  replay: z.enum(["column", "cards", "time"]).optional(),
  labels: z.array(label).max(32).optional()
}).refine(({earlier, omitted, recentTurns = []}) => {
  const count = omitted + earlier.length + recentTurns.length;
  return earlier.reduce((n, item) => n + item.text.length, 0) <= 12000 &&
    earlier.every(({turn}, i) => turn > (earlier[i-1]?.turn ?? 0) && turn <= count && !recentTurns.includes(turn)) &&
    recentTurns.every((turn,i) => turn > (recentTurns[i-1] ?? 0) && turn <= count);
}, "Invalid journal order or size");

// Older browsers send an advisory topic. No client field can provide evidence.
export const MemoryStateSchema = z.object({
  activeTopic: z.enum(["education", "experience", "projects", "fit", "technical", "general"]),
  recentSources: z.array(z.object({title: z.string().max(300), sourceType: z.string().max(50)})).max(4),
  askedEntities: z.array(z.string().max(60)).max(12),
  lastIntent: z.enum(["education-schools", "education-coursework", "experience-list", "experience-specific",
    "project-list", "project-specific", "role-fit", "technical-depth", "behavioral", "follow-up", "inventory", "general"]),
  labels: z.array(label).max(32).optional()
});

export const InterviewRequestSchema = z.strictObject({
  question: publicText(2000).transform(text => text.trim()),
  roleId: z.string().min(2).max(64).optional(),
  history: z.array(InterviewTurnSchema).max(8).refine(turns =>
    turns.length % 2 === 0 && turns.every((m,i) => m.role === (i%2 ? "assistant" : "user")),
    "History must contain complete public exchanges").optional(),
  conversationSummary: z.union([z.literal(""), publicText(1600)]).optional(),
  memoryState: MemoryStateSchema.optional(),
  journal: journal.optional(),
  topK: z.number().int().min(3).max(15).optional()
}).refine(({history = [], journal}) => !journal?.recentTurns || journal.recentTurns.length * 2 === history.length,
  "Every recent turn must have one completed exchange");

export const EvidenceSearchQuerySchema = z.object({
  q: publicText(500).refine(q => q.trim().length >= 3),
  roleId: z.string().max(64).optional(),
  topK: z.coerce.number().int().min(1).max(15).optional()
});

export type InterviewRequest = z.infer<typeof InterviewRequestSchema>;
export type TurnLabel = z.infer<typeof label>;

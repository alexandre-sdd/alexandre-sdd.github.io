import {
  DEFAULT_ROLE_ID, ROLE_PRESETS, ROLE_PRESET_MAP, SEEDED_QUESTIONS, loadGeneratedCorpus,
  retrieveEvidence, retrievalMode
} from "@portfolio/interview-core";
import type { InterviewTurn, RetrievalMatch, RolePreset } from "@portfolio/interview-core";
import type { AppConfig } from "../config.js";
import type { InterviewRequest, TurnLabel } from "../schemas.js";
import { checkClaims, citation, timeline } from "./grounding.js";
import { ReplyError, type GroundingResult } from "./checked-reply.js";

const protocol = "semantic-v2";

export interface LlmAnswer {
  grounding?: GroundingResult;
  language?: "en"|"fr"|"other";
  answer: string;
  citationIds?: string[];
  labels?: TurnLabel[];
  followUps?: string[];
  usage?: {inputTokens: number, outputTokens: number};
  confidence?: "high" | "medium" | "low";
}

export interface LlmGenerationInput {
  question: string;
  role: RolePreset;
  history: InterviewTurn[];
  conversationSummary?: string;
  journal: NonNullable<InterviewRequest["journal"]>;
  turn: number;
  asOf: string;
  evidence: RetrievalMatch[];
  chronology: RetrievalMatch[];
}

type TokenSink = (token: string) => Promise<void> | void;
export interface LlmService {
  generate(input: LlmGenerationInput): Promise<LlmAnswer>;
  stream?(input: LlmGenerationInput, onToken: TokenSink): Promise<LlmAnswer>;
}

type Origin = "provider" | "fallback" | "mock" | "connection";
type Emit = (event: {type:"meta"|"token"|"done"; [key:string]:unknown}) => void | Promise<void>;
const excerpt = (s: string) => s.length <= 450 ? s : s.slice(0,447).trimEnd() + "…";

function preview(input: LlmGenerationInput): LlmAnswer {
  const best = input.evidence[0]?.chunk;
  if (!best) return {answer:"No matching portfolio record was found.", confidence:"low"};
  return {
    answer: "Offline preview · " + best.title + "\n" + excerpt(best.text),
    citationIds: [best.id], confidence:"low",
    followUps: ["What part did you work on?", "How did you test it?"]
      .filter(q => !input.history.some(t => t.content === q))
  };
}

function visibleTurns(input: LlmGenerationInput) {
  const turns = new Set(input.journal.earlier.map(item => item.turn));
  for (let i = input.turn - input.history.length / 2; i <= input.turn; i++) turns.add(i);
  return turns;
}

function sourceViews(cited: RetrievalMatch[]) {
  const seen = new Set<string>();
  return cited.flatMap(({chunk}) => {
    const id = chunk.projectId ?? chunk.sourceId;
    if (seen.has(id)) return [];
    seen.add(id);
    return [{id, title:chunk.title, why:chunk.section, publicUrl:chunk.publicUrl, sourceType:chunk.sourceType}];
  });
}

export function createInterviewService(config: AppConfig, llm: LlmService) {
  const corpus = loadGeneratedCorpus();
  const byId = new Map(corpus.chunks.map(chunk => [chunk.id, chunk]));
  const profile = timeline(corpus.chunks);
  const mode = config.useMockResponses ? "mock" : "openai";
  const top = Math.min(15, Math.max(3, Math.trunc(config.retrievalTopK)));

  async function prepare(params: InterviewRequest, role: RolePreset): Promise<LlmGenerationInput> {
    const history = params.history ?? [];
    const journal = params.journal ?? {earlier:[], omitted:0, references:[]};
    const turn = journal.omitted + journal.earlier.length + history.length/2 + 1;
    const references = journal.references.filter(id => byId.has(id));
    // Legacy topic strings and UI replay IDs can only point to existing records.
    if (!params.journal) {
      for (const source of params.memoryState?.recentSources ?? []) {
        const chunk = corpus.chunks.find(c => c.title === source.title && c.sourceType === source.sourceType);
        if (chunk) references.push(chunk.id);
      }
    }
    if (journal.replay) {
      const recording = corpus.chunks.find(c => c.projectId === "condorchito");
      if (recording) references.unshift(recording.id);
    }
    const evidence = await retrieveEvidence(corpus, params.question, {
      topK: params.topK ?? top, previousQuestion: history.at(-2)?.content,
      referenceIds: [...new Set(references)].slice(0,8)
    });
    // Pair detailed passages with the source’s own scope and result when
    // available. This also keeps academic status attached to a project.
    const subjects = new Set(evidence.map(m => m.chunk.sourceId));
    const summaries = corpus.chunks.filter(c => subjects.has(c.sourceId) && c.id.endsWith(":summary"))
      .map(chunk => ({chunk,score:0,reasons:["Source summary"]}));
    const input: LlmGenerationInput = {
      question:params.question, role, history, turn, asOf:new Date().toISOString().slice(0,10),
      conversationSummary:params.journal ? undefined : params.conversationSummary,
      journal:{...journal, references:[...new Set(references)].slice(0,8)},
      evidence, chronology:[...profile,...summaries].filter(m => !evidence.some(e => e.chunk.id === m.chunk.id))
    };
    const visible = visibleTurns(input);
    input.journal.labels = journal.labels?.filter(l => visible.has(l.turn) && l.turn < turn);
    return input;
  }

  async function run(params: InterviewRequest, emit?: Emit) {
    const role = ROLE_PRESET_MAP.get(params.roleId ?? "") ?? ROLE_PRESET_MAP.get(DEFAULT_ROLE_ID)!;
    await emit?.({type:"meta", protocol, mode, role, citations:[], projectsUsed:[]});
    const ping = /^(?:test|testing|just testing|ping)[.!?]*$/i.test(params.question);
    const input = ping ? undefined : await prepare(params, role);
    let result: LlmAnswer;
    let origin: Origin;
    let streamed = false;
    let failure:ReplyError["code"]|"provider"|undefined;
    if (!input) {
      origin = "connection";
      result = {answer:"I’m here. What would you like to ask?", confidence:"high"};
    } else if (config.useMockResponses) {
      origin = "mock";
      result = preview(input);
    } else {
      try {
        result = emit && llm.stream
          ? await llm.stream(input, async text => { streamed = true; await emit({type:"token", text}); })
          : await llm.generate(input);
        if (!result.answer?.trim() || result.answer.length > 2000) throw new Error("Invalid answer");
        origin = "provider";
      } catch (error) {
        failure=error instanceof ReplyError ? error.code : "provider";
        if (streamed) throw new Error("Interrupted response");
        // Never start a second billable generation or backfill facts from chat.
        origin = "fallback";
        result = {answer:"I couldn’t verify an answer right now. Please try again or check the published work.", confidence:"low"};
      }
    }
    const evidence = input?.evidence ?? [];
    const pool = new Map([...evidence, ...input?.chronology ?? []].map(match => [match.chunk.id, match]));
    const ids = [...new Set(result.citationIds ?? [])];
    const cited = ids.flatMap(id => pool.get(id) ?? []);
    const projectsUsed = sourceViews(cited);
    // Native checks bind each measurement to its own statement. Never use a
    // different record or a visitor-provided number to validate that claim.
    const checks = result.grounding
      ? [...new Set(result.grounding.checks)]
      : checkClaims(result.answer, cited.map(c => c.chunk), cited.length !== ids.length);
    const visible = input && visibleTurns(input);
    const updated = result.labels?.filter(l => visible?.has(l.turn)) ?? [];
    // A new label can coexist with an earlier exclusion on the same visitor turn.
    const retained = input?.journal.labels ?? [];
    const labels = [...new Map([...retained,...updated].map(l=>[l.turn+"/"+l.kind,l])).values()].slice(-32);
    const memoryState = ping && params.memoryState ? params.memoryState : {
      activeTopic:"general", lastIntent:"general", askedEntities:[], labels,
      recentSources:projectsUsed.slice(0,4).map(({title, sourceType}) => ({title,sourceType}))
    };
    const payload = {
      protocol, origin, mode, role, answer:result.answer, projectsUsed,
      grounding:result.grounding?.path, language:result.language,
      diagnostics:failure ? {failure} : {decisions:result.grounding?.decisions},
      related:[],
      citations:cited.map(item => {
        const excerpts=result.grounding?.excerpts.get(item.chunk.id);
        return {...citation(item),...(excerpts?.length ? {excerpt:excerpts.join(" … ")} : {})};
      }),
      confidence:checks.length || (!ping && !cited.length) ? "low" : result.confidence ?? "medium",
      checks, memoryState, followUps:result.followUps ?? [], usage:result.usage,
      retrieval:{
        mode:ping ? "none" : retrievalMode(evidence), topK:input ? params.topK ?? top : 0,
        results:evidence.map(match => ({...citation(match),score:match.score,reasons:match.reasons}))
      }
    };
    if (emit) {
      if (!streamed) await emit({type:"token",text:payload.answer});
      await emit({type:"done",payload});
    }
    return payload;
  }

  return {
    prepareQuestion: (params: InterviewRequest) => prepare(params, ROLE_PRESET_MAP.get(params.roleId ?? "") ?? ROLE_PRESET_MAP.get(DEFAULT_ROLE_ID)!),
    answerQuestion: (params: InterviewRequest) => run(params),
    streamQuestion: (params: InterviewRequest, emit: Emit) => run(params, emit),
    getConfigPayload: () => ({
      protocol, defaultRoleId:DEFAULT_ROLE_ID, roles:ROLE_PRESETS, seededQuestions:SEEDED_QUESTIONS,
      corpus:{generatedAt:corpus.generatedAt, chunkCount:corpus.chunkCount}
    }),
    async searchEvidence(query: string, _roleId?: string, topK = top) {
      const matches = await retrieveEvidence(corpus, query, {topK});
      return matches.map(m => ({...citation(m),score:m.score,reasons:m.reasons}));
    }
  };
}

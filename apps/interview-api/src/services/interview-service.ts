import { retrievalHints, correctionTarget, requestText, completionQuestion, styleTransfer } from "./continuity.js";
import { languageOf } from "./language.js";
import {
  DEFAULT_ROLE_ID, ROLE_PRESETS, ROLE_PRESET_MAP, SEEDED_QUESTIONS, loadGeneratedCorpus,
  ownerFacts, aboutSpeaker, careerRecords, openRequest, selectContext, retrieveEvidence, retrievalMode
} from "@portfolio/interview-core";
import type { KnowledgeFact, InterviewTurn, RetrievalMatch, RolePreset } from "@portfolio/interview-core";
import type { AppConfig } from "../config.js";
import type { InterviewRequest } from "../schemas.js";
import { checkClaims, citation, timeline } from "./grounding.js";
import { identifyAssistant } from "../../../../interview/identity.js";
import { ReplyError, type GroundingResult } from "./delivery.js";
import { visitorTurns, suppliedRecords } from "./contract.js";
import { demoReply, mentionsTrying, onlyWantsDemo, openable, wantsDemo } from "../../../../interview/demos.js";
import { smallTalk } from "./talk.js";
import { privateInput } from "../../../../interview/privacy.js";

const protocol = "semantic-v2";

export interface LlmAnswer {
  grounding?: GroundingResult;
  language?: "en"|"fr"|"other";
  answer: string;
  citationIds?: string[];
  profileIds?: string[];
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
  owner?: KnowledgeFact[];
  /** Records behind the career sheet. Absent when the sheet is withheld. */
  career?: RetrievalMatch[];
  searchMode?: string;
}

export interface LlmService {
  generate(input: LlmGenerationInput): Promise<LlmAnswer>;
}

type Origin = "provider" | "fallback" | "mock" | "connection" | "identity" | "demo";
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
  for (let i = 0; i < input.history.length / 2; i++) {
    turns.add(input.journal.recentTurns?.[i] ?? input.turn - input.history.length / 2 + i);
  }
  return turns;
}

function sourceViews(cited: RetrievalMatch[]) {
  const seen = new Set<string>();
  return cited.flatMap(({chunk}) => {
    const id = chunk.assignmentId ?? chunk.projectId ?? chunk.sourceId;
    if (seen.has(id)) return [];
    seen.add(id);
    return [{id, title:chunk.title, why:chunk.section, publicUrl:chunk.publicUrl, sourceType:chunk.sourceType}];
  });
}

export function createInterviewService(config: AppConfig, llm: LlmService) {
  const corpus = loadGeneratedCorpus();
  const byId = new Map(corpus.chunks.map(chunk => [chunk.id, chunk]));
  const demoRecords = openable.flatMap(d => {
    const chunk = byId.get(d.source);
    return chunk ? [{chunk, score:0, reasons:["Something to open"]}] : [];
  });
  const profile = timeline(corpus.chunks);
  const mode = config.useMockResponses ? "mock" : "openai";
  const top = Math.min(15, Math.max(3, Math.trunc(config.retrievalTopK)));

  async function prepare(params: InterviewRequest, role: RolePreset): Promise<LlmGenerationInput> {
    const history = params.history ?? [];
    const journal = params.journal ?? {earlier:[], omitted:0, references:[]};
    const turn = journal.omitted + journal.earlier.length + history.length/2 + 1;
    const references = journal.references.filter(id => byId.has(id) || ownerFacts.some(f => f.sourceId === id));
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
    const input:LlmGenerationInput={
      question:params.question, role, history, turn, asOf:new Date().toISOString().slice(0,10),
      conversationSummary:params.journal ? undefined : params.conversationSummary,
      journal:{...journal,references:[...new Set(references)].slice(0,8)},
      evidence:[],chronology:[]
    };
    const visible=visibleTurns(input);
    input.journal.labels=journal.labels?.filter(l=>visible.has(l.turn) && l.turn<turn);
    // A hello or a thank-you needs no records, so none are looked up or sent.
    if(!config.useMockResponses&&smallTalk(input))return {...input,owner:[],searchMode:"none"};
    const hints=retrievalHints(input);
    const repair=correctionTarget(input);
    const query=repair??input.question;
    const academic=completionQuestion(query);
    const styleOnly=styleTransfer(query) && !/\b(?:your|my|ton|votre|mon|portfolio|project|projet)\b/i.test(query);
    if(repair||academic||styleOnly)hints.referenceIds=[];
    input.journal.references=hints.referenceIds;
    const evidence = await retrieveEvidence(corpus,requestText(input),{
      topK:params.topK??top,...hints
    });
    // Pair detailed passages with the source’s own scope and result when
    // available. This also keeps academic status attached to a project.
    const subjects = new Set(evidence.map(m => m.chunk.sourceId));
    const summaries = corpus.chunks.filter(c => subjects.has(c.sourceId) && c.id.endsWith(":summary"))
      .map(chunk => ({chunk,score:0,reasons:["Source summary"]}));
    // Offline previews show a retrieved excerpt, with no generative prompt.
    if(config.useMockResponses)return {...input,evidence};
    const open=openRequest(query);
    const said=[...visitorTurns(input)].filter(([n])=>n<turn).sort(([a],[b])=>a-b).map(([,text])=>text);
    const personal=!styleOnly && !privateInput(query) && aboutSpeaker(query,said);
    const reviewed=open || personal ? corpus.chunks.filter(c=>c.id.startsWith("skills:") || c.id.endsWith(":highlights") || c.facts?.some(f=>f.public && f.origin==="portfolio"))
      .map(chunk=>({chunk,score:0,reasons:["Reviewed work"]})) : [];
    const candidates=new Map([...profile,...summaries,...reviewed].map(m=>[m.chunk.id,m]));
    const pool=[...evidence,...[...candidates.values()].filter(m=>!evidence.some(e=>e.chunk.id===m.chunk.id))];
    const selected=selectContext(pool,query,{...hints,history});
    if(personal && !selected.named){
      const seen=new Set(selected.evidence.map(m=>m.chunk.id));
      selected.evidence.push(...pool.filter(({chunk})=>!seen.has(chunk.id) &&
        (chunk.facts?.some(f=>f.public && f.origin==="portfolio") || chunk.id.startsWith("skills:"))));
      // The published page can lag behind the work. The owner's later account
      // of an assignment always travels with the earlier stage.
      selected.owner.push(...ownerFacts.filter(f=>f.public && !selected.owner.includes(f)));
    }
    const chosen=styleOnly?[]:academic?pool.filter(({chunk})=>
      chunk.sourceType==="education" && chunk.facts?.some(f=>f.status==="completed")):selected.evidence;
    input.searchMode=retrievalMode(evidence);
    input.evidence=chosen.filter(m=>m.score>0);
    input.chronology=chosen.filter(m=>m.score===0);
    // Links come from citations, so what can be opened travels with the request.
    if(!styleOnly && (wantsDemo(query,history.at(-2)?.content) || mentionsTrying(query)))
      input.chronology.push(...demoRecords.filter(m=>!chosen.some(c=>c.chunk.id===m.chunk.id)));
    input.owner=styleOnly||academic?[]:selected.owner;
    if(!styleOnly && !privateInput(query))input.career=careerRecords().map(chunk=>({chunk,score:0,reasons:["Career sheet"]}));
    return input;
  }

  async function run(params: InterviewRequest, emit?: Emit) {
    const role = ROLE_PRESET_MAP.get(params.roleId ?? "") ?? ROLE_PRESET_MAP.get(DEFAULT_ROLE_ID)!;
    await emit?.({type:"meta", protocol, mode, role, citations:[], projectsUsed:[]});
    const self = identifyAssistant(params.question,params.history?.at(-1)?.content);
    const ping = /^(?:test|testing|just testing|ping)[.!?]*$/i.test(params.question);
    // Asked only for something to open, the list is the whole answer.
    const demo = !ping && !self && onlyWantsDemo(params.question,params.history?.at(-2)?.content)
      ? demoReply(params.question,params.history ?? []) : undefined;
    const input = ping || self || demo ? undefined : await prepare(params, role);
    let result: LlmAnswer;
    let origin: Origin;
    let failure:ReplyError["code"]|"provider"|undefined;
    if (self) {
      origin="identity";
      result={...self,confidence:"high"};
    } else if (demo) {
      origin="demo";
      result={answer:demo.content,language:demo.language,confidence:"high",
        citationIds:openable.filter(d=>demo.demos.includes(d.id)).map(d=>d.source)};
    } else if (!input) {
      origin = "connection";
      result = {answer:"I’m here. What would you like to ask?", confidence:"high"};
    } else if (config.useMockResponses) {
      origin = "mock";
      result = preview(input);
    } else {
      try {
        // The provider exposes no token sink. Both transports use the same
        // completed, checked result and derive all metadata before publication.
        result = await llm.generate(input);
        if (!result.answer?.trim() || result.answer.length > 2000) throw new Error("Invalid answer");
        origin = "provider";
      } catch (error) {
        failure=error instanceof ReplyError ? error.code : "provider";
        // Never start a second billable generation or backfill facts from chat.
        origin = "fallback";
        const language = languageOf(input.question, languageOf(input.history.at(-1)?.content ?? ""));
        result = {language, confidence:"low", answer:language === "fr"
          ? "Je n’ai pas pu vérifier ma réponse. Vous pouvez réessayer ou consulter mes travaux publiés."
          : "I couldn’t verify an answer right now. Please try again or check the published work."};
      }
    }
    const evidence = input?.evidence ?? [];
    const pool = new Map((input ? suppliedRecords(input) : demo ? demoRecords : []).map(match => [match.chunk.id, match]));
    const unanswered = origin === "fallback" || result.grounding?.path === "withheld";
    const ids = unanswered ? [] : [...new Set(result.citationIds ?? [])];
    const cited = ids.flatMap(id => pool.get(id) ?? []);
    const projectsUsed = sourceViews(cited);
    const unsupportedReferences = (result.grounding?.unsupportedReferences.length ?? 0) + ids.length - cited.length;
    const checks = result.grounding
      ? [...new Set(result.grounding.checks)]
      : checkClaims(result.answer, cited.map(c => c.chunk));
    // Carry only legacy advisory tags for visitor quotes visible this turn.
    const labels = input?.journal.labels ?? [];
    const memoryState = ping && params.memoryState ? params.memoryState : {
      activeTopic:"general", lastIntent:"general", askedEntities:[], labels,
      recentSources:projectsUsed.slice(0,4).map(({title, sourceType}) => ({title,sourceType}))
    };
    const profileSources = unanswered ? [] : ownerFacts
      .filter(fact => fact.public && result.profileIds?.includes(fact.sourceId))
      // Where a note came from is for the reviewers. Visitors get its text.
      .map(({sourceId:id, fr, en}) => ({id, text:result.language === "fr" ? fr : en}));
    const payload = {
      protocol, origin, mode, role, answer:result.answer, projectsUsed, unanswered,
      grounding:result.grounding?.path, language:result.language,
      diagnostics:failure ? {failure} : {decisions:result.grounding?.decisions, unsupportedReferences,
        recovery:result.grounding?.recovery,alternativeRejected:result.grounding?.alternativeRejected},
      related:[],
      profileSources,
      citations:cited.map(item => {
        const excerpts=result.grounding?.excerpts.get(item.chunk.id);
        return {...citation(item),...(excerpts?.length ? {excerpt:excerpts.join(" … ")} : {})};
      }),
      confidence:unsupportedReferences || checks.length || (!ping && !self && !cited.length && !profileSources.length) ? "low" : result.confidence ?? "medium",
      checks, memoryState, followUps:unanswered ? [] : result.followUps ?? [], usage:result.usage,
      retrieval:{
        mode:!input ? "none" : input.searchMode??retrievalMode(evidence), topK:input ? params.topK ?? top : 0,
        results:evidence.map(match => ({...citation(match),score:match.score,reasons:match.reasons}))
      }
    };
    if (emit) {
      await emit({type:"token",text:payload.answer});
      await emit({type:"done",payload});
    }
    return payload;
  }

  return {
    prepareQuestion: (params: InterviewRequest) => prepare(params, ROLE_PRESET_MAP.get(params.roleId ?? "") ?? ROLE_PRESET_MAP.get(DEFAULT_ROLE_ID)!),
    answerQuestion: (params: InterviewRequest) => run(params),
    streamQuestion: (params: InterviewRequest, emit: Emit) => run(params, emit),
    getConfigPayload: () => ({
      protocol, version:"3.6", defaultRoleId:DEFAULT_ROLE_ID, roles:ROLE_PRESETS, seededQuestions:SEEDED_QUESTIONS,
      corpus:{generatedAt:corpus.generatedAt, chunkCount:corpus.chunkCount}
    }),
    async searchEvidence(query: string, _roleId?: string, topK = top) {
      const matches = await retrieveEvidence(corpus, query, {topK});
      return matches.map(m => ({...citation(m),score:m.score,reasons:m.reasons}));
    }
  };
}

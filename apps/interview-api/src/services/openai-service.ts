import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { broadOpener, careerSheet, openingSheet, leadWork, openRequest, ownerFacts, type KnowledgeFact } from "@portfolio/interview-core";
import type { AppConfig } from "../config.js";
import type { LlmGenerationInput, LlmService } from "./interview-service.js";
import { policy } from "./voice.js";
import { conversationState, limits, correctionTarget, styleTransfer, completionQuestion } from "./continuity.js";
import { Draft } from "./contract.js";
import { deliver, ReplyError } from "./delivery.js";
import { languageOf } from "./language.js";
import { mentionsTrying, offered, openable, wantsDemo } from "../../../../interview/demos.js";
import { authorizationAsked } from "./answers.js";
import { guidance, mayIntroduce, smallTalk, withoutIntroduction } from "./talk.js";

const format = zodTextFormat(Draft, "portfolio_reply");

export function generationMessages(input: LlmGenerationInput) {
  const { question, history, journal, role, turn, asOf } = input;
  const lang = languageOf(question, languageOf(history.at(-1)?.content ?? ""));
  const size = guidance(input,lang);
  if(smallTalk(input))return [
    {role:"system", content:policy},
    {role:"user", content:JSON.stringify({conversation:{
      earlierVisitorMessages:[...journal.earlier.map(e=>e.text),...history.filter(m=>m.role==="user").map(m=>m.content)].slice(-4),
      visitor:{turn, question}
    },reminder:size+(mayIntroduce(input)?"":" Do not say who you are.")+" No sources, no claims, alternative null. Write in "+(lang==="fr"?"French":"English")+"."})}
  ] satisfies OpenAI.Responses.ResponseInput;
  const passage = (fact: KnowledgeFact) => ({
    sourceId:fact.sourceId, assignment:fact.assignmentId, actor:fact.actor, status:fact.status,
    ...(fact.origin==="owner"?{recordedAt:fact.date?.match(/\d{4}-\d\d-\d\d/)?.[0]}:{date:fact.date}), measurements:fact.measurements.length ? fact.measurements : undefined,
    text:fact[lang]
  });
  const repair=correctionTarget(input);
  const styleOnly=styleTransfer(question) && !/\b(?:your|my|ton|votre|mon|portfolio|project|projet)\b/i.test(question);
  const academic=completionQuestion(repair??question);
  // An opener gets the lead work only, so there is no whole file to recite.
  // The checks still read every record in the input.
  const opener=broadOpener(repair??question);
  const leads=new Set([...Object.values(leadWork).flat(),"bio:career","bio:craft-rollout"]);
  const records=[...input.evidence,...input.chronology].filter(m=>!opener||leads.has(m.chunk.id));
  const selected=styleOnly?[]:academic?records.filter(({chunk})=>chunk.sourceType==="education"):records;
  // Records added in full for a question about the speaker are not search hits.
  // Their reviewed facts say what matters, so the passage is not repeated.
  const added=(m:(typeof selected)[number])=>m.reasons.includes("Reviewed work")&&!!m.chunk.facts?.some(f=>f.public);
  const published = selected.map(m => ({chunk:m.chunk,brief:added(m)})).map(({chunk,brief}) => ({
    sourceId:chunk.id, assignment:chunk.assignmentId ?? chunk.projectId ?? chunk.sourceId,
    title:chunk.title, type:chunk.sourceType, section:chunk.section,
    academic:chunk.academic, text:brief?undefined:chunk.text, facts:chunk.facts?.filter(f=>f.public).map(passage)
  }));
  const conversation = {
    unansweredRequestToRevisit:repair, reusePreviousStyle:styleTransfer(question),
    state:conversationState(input), format:limits(question),
    manualFocus:role.id === "auto" ? undefined : role.label,
    earlierVisitorStatements:journal.earlier, omitted:journal.omitted,
    inferredLabels:journal.labels, previousCitationHints:repair||styleOnly||academic?[]:journal.references,
    recordingViewed:journal.replay, unverifiedLegacySummary:input.conversationSummary,
    recent:history.map(({role,content},i) => ({
      turn:journal.recentTurns?.[Math.floor(i/2)] ?? turn - history.length/2 + Math.floor(i/2),
      speaker:role === "user" ? "visitor" : "generated", content:role === "user" ? content : withoutIntroduction(content) || content
    })),
    visitor:{turn, question}
  };
  // The only things a visitor can open. Without the list the model offers
  // internal work that nobody outside can try.
  const trying=!styleOnly&&(wantsDemo(repair??question,history.at(-2)?.content)||mentionsTrying(repair??question));
  const shown=trying?offered(history):new Set<string>();
  const statements=styleOnly||academic?[]:(input.owner??ownerFacts).filter(f=>f.public&&(!opener||leads.has(f.sourceId))).map(passage);
  const given=new Set([...statements,...published.flatMap(p=>p.facts??[])].map(f=>f.sourceId));
  return [
    {role:"system", content:policy},
    {role:"user", content:JSON.stringify({asOf,careerSheet:!input.career?.length?undefined:opener?openingSheet():{...careerSheet(undefined,given),...(authorizationAsked(question)?{}:{workAuthorization:undefined})},published,startingPoints:[undefined,"profile"].includes(openRequest(repair??question))?undefined:leadWork,
      approvedOwnerStatements:statements,
      canBeOpened:trying?openable.map(d=>({title:d.title,sourceId:d.source,what:d[lang],alreadyOffered:shown.has(d.id)||undefined})):undefined,conversation,
      reminder:styleOnly?undefined:(trying?"If the visitor wants something to try or see running, offer only canBeOpened, in that order, skipping what was already offered, and say what each one is. Links appear under your reply. Nothing else can be opened from here: say so if they ask for it. ":"")+(size?size+" ":"")+"Answer visitor.question directly and warmly, as “I” even when the visitor says “he” or “Alexandre”. "+(mayIntroduce(input)?"":"Do not say who you are. ")+"About yourself, add no reason, feeling, reaction, finding or effect that the records do not state. claims is [] unless you calculate or reuse the visitor’s own figures. Write in "+(lang==="fr"?"French":"English")+", unless the visitor asks for a reply in another language."})}
  ] satisfies OpenAI.Responses.ResponseInput;
}

export function createOpenAiInterviewService(config: AppConfig, transport?: typeof fetch): LlmService {
  if (!config.openaiApiKey) throw new Error("OPENAI_API_KEY is required when mock mode is disabled.");
  const client = new OpenAI({
    fetch:transport, apiKey:config.openaiApiKey, baseURL:config.openaiBaseUrl, maxRetries:0, timeout:75_000
  });

  // One private stream for both endpoints. A complete-looking JSON prefix,
  // even followed by EOF, is not a successful provider completion.
  return {async generate(input) {
    const stream = await client.responses.create({
      model:config.openaiModel, input:generationMessages(input), store:false,
      text:{format}, max_output_tokens:2000, stream:true
    });
    let raw = "";
    let completed: OpenAI.Responses.Response | undefined;
    for await (const event of stream) {
      if (completed) throw new ReplyError("schema");
      switch (event.type) {
        case "response.output_text.delta":
          raw += event.delta;
          if (raw.length > 64000) throw new ReplyError("size");
          break;
        case "response.completed":
          completed = event.response;
          break;
        case "response.incomplete":
        case "response.failed":
        case "response.refusal.delta":
        case "error":
          throw new ReplyError("incomplete");
      }
    }
    if (completed?.status !== "completed" || completed.error || completed.incomplete_details)
      throw new ReplyError("incomplete");
    const messages = completed.output.filter(item=>item.type!=="reasoning");
    const message = messages[0];
    if (messages.length !== 1 || message.type !== "message" || message.status !== "completed" ||
        message.role !== "assistant" || message.content.length !== 1 ||
        message.content[0].type !== "output_text" || message.content[0].text !== raw)
      throw new ReplyError("schema");
    const usage = completed.usage;
    return {...await deliver(input,raw), usage:usage && {
      inputTokens:usage.input_tokens, outputTokens:usage.output_tokens
    }};
  }};
}

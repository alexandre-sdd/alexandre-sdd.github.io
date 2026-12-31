import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { ownerFacts, type KnowledgeFact } from "@portfolio/interview-core";
import type { AppConfig } from "../config.js";
import type { LlmGenerationInput, LlmService } from "./interview-service.js";
import { policy } from "./voice.js";
import { dialogueContext, limits, correctionTarget, styleTransfer, completionQuestion } from "./continuity.js";
import { deliver, Draft, ReplyError } from "./delivery.js";
import { languageOf } from "./language.js";

const format = zodTextFormat(Draft, "portfolio_reply");

export function generationMessages(input: LlmGenerationInput) {
  const { question, history, journal, role, turn, asOf } = input;
  const lang = languageOf(question, languageOf(history.at(-1)?.content ?? ""));
  const passage = (fact: KnowledgeFact) => ({
    sourceId:fact.sourceId, assignment:fact.assignmentId, actor:fact.actor, status:fact.status,
    ...(fact.origin==="owner"?{recordedAt:fact.date}:{date:fact.date}), measurements:fact.measurements.length ? fact.measurements : undefined,
    text:fact[lang]
  });
  const repair=correctionTarget(input);
  const styleOnly=styleTransfer(question) && !/\b(?:your|my|ton|votre|mon|portfolio|project|projet)\b/i.test(question);
  const academic=completionQuestion(repair??question);
  const records=[...input.evidence,...input.chronology];
  const selected=styleOnly?[]:academic?records.filter(({chunk})=>chunk.sourceType==="education"):records;
  const published = selected.map(({chunk}) => ({
    sourceId:chunk.id, assignment:chunk.assignmentId ?? chunk.sourceId,
    title:chunk.title, type:chunk.sourceType, section:chunk.section,
    academic:chunk.academic, text:chunk.text, facts:chunk.facts?.filter(f=>f.public).map(passage)
  }));
  const conversation = {
    unansweredRequestToRevisit:repair, reusePreviousStyle:styleTransfer(question),
    untrustedVisitorFocus:dialogueContext(input), format:limits(question),
    manualFocus:role.id === "auto" ? undefined : role.label,
    earlierVisitorStatements:journal.earlier, omitted:journal.omitted,
    inferredLabels:journal.labels, previousCitationHints:repair||styleOnly||academic?[]:journal.references,
    recordingViewed:journal.replay, unverifiedLegacySummary:input.conversationSummary,
    recent:history.map(({role,content},i) => ({
      turn:journal.recentTurns?.[Math.floor(i/2)] ?? turn - history.length/2 + Math.floor(i/2),
      speaker:role === "user" ? "visitor" : "generated", content
    })),
    visitor:{turn, question}
  };
  return [
    {role:"system", content:policy},
    {role:"user", content:JSON.stringify({asOf,published,
      approvedOwnerStatements:styleOnly||academic?[]:ownerFacts.filter(f=>f.public).map(passage),conversation})}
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

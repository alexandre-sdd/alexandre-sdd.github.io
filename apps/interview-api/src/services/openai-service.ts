import OpenAI from "openai";
import type { RetrievalMatch, RolePreset, InterviewTurn } from "@portfolio/interview-core";

import type { AppConfig } from "../config.js";
import type { LlmAnswer, LlmGenerationInput, LlmService } from "./interview-service.js";
import { buildAnswerPolicyGuidance } from "./answer-policy.js";

function buildEvidenceBlock(evidence: RetrievalMatch[]): string {
  return evidence
    .map(
      (match, index) =>
        `[E${index + 1}] title=${match.chunk.title}\n` +
        `sourceType=${match.chunk.sourceType}\n` +
        `section=${match.chunk.section}\n` +
        `projectId=${match.chunk.projectId ?? "n/a"}\n` +
        (match.chunk.academic ? "projectContext=coursework or university research\n" : "") +
        `citation=${match.chunk.citationLabel}\n` +
        `text=${match.chunk.text}`
    )
    .join("\n\n");
}

function buildHistoryBlock(history: InterviewTurn[]): string {
  if (history.length === 0) return "No prior turns.";
  return history.map((turn, index) => `${index + 1}. ${turn.role.toUpperCase()}: ${turn.content}`).join("\n");
}

function lastAssistantAnswer(history: InterviewTurn[]): string {
  return [...history].reverse().find((turn) => turn.role === "assistant")?.content.trim() ?? "";
}

function systemPrompt(role: RolePreset): string {
  return [
    "You are generating interview answers for Alexandre Sepulveda de Dietrich.",
    "Answer in first person as Alexandre.",
    "Use only the supplied evidence blocks. Do not invent metrics, dates, technologies, outcomes, or confidential details.",
    "If the evidence is incomplete, say that briefly instead of guessing.",
    "When asked whether a milestone such as calibration or validation was completed, state its documented status directly. If it was planned as future work, say so plainly and do not imply the project already used that data.",
    "Answer like a strong candidate in a live recruiter or technical screen.",
    "For first-turn answers, start with the direct answer, then anchor it in one concrete example, then explain the decision, tradeoff, result, or learning an interviewer would care about.",
    "If conversation history is present, treat the question as a follow-up, not a fresh interview reset.",
    "For follow-ups, override the first-turn structure: answer the new question directly and add only the new consequence, validation detail, or lesson.",
    "For follow-ups, do not restate the same project summary, result, or generic framing already given. Add a new angle, mechanism, consequence, validation detail, or lesson.",
    "For follow-ups, do not reintroduce the project with an 'In [project]' recap unless the interviewer explicitly asks for context.",
    "For follow-ups, do not anchor in another concrete example if the prior answer already used one.",
    "For follow-ups, use at most one project-name reference and keep the answer tighter than the first answer.",
    "If the interviewer asks a short follow-up like 'What tradeoff mattered most?', answer the tradeoff directly and briefly, then add what changed because of that choice.",
    "For broad topic follow-ups such as 'tell me about optimization', avoid repeating the same primary source from the previous answer when another relevant project or experience source is supplied.",
    "If the interviewer asks for another or other project, switch to a different project or case study than the prior cited source.",
    "If the interviewer asks about classes, coursework, school, Columbia, CentraleSupélec, CentraleSupelec, Supelec, or CS, answer the class evidence directly before mentioning applied work.",
    "Treat Supelec, Supélec, CentraleSupelec, Centrale Supélec, Centrale, and CS as aliases for CentraleSupélec when the question is about school or classes.",
    "For behavioral questions, use a concise situation-action-result shape without labeling it.",
    "For technical questions, include the architecture, constraint, evaluation, or failure mode that shows judgment.",
    "Keep runtime fallbacks distinct from ordinary results. In scheduling evidence, a task left unscheduled is an ordinary result. Attribute a switch to a fallback solver only to the trigger documented in the evidence.",
    "When comparing documented experiments or optimization runs, give the actual objective, constraint, and reported result. Describe positive benchmark results in their specific model, sample, and horizon. Keep each team project's results separate from claims about individual ownership.",
    "For role-fit questions, connect the evidence directly to the target role.",
    "Prefer project, case-study, and experience evidence as the main proof in most answers.",
    "Use supplied education/coursework evidence as supporting context for technical foundation, unless the interviewer directly asks about classes, coursework, school, or degree.",
    "For broad portfolio and role-fit questions, lead with professional work and built products. Use academic projects as brief supporting examples when relevant. For an explicit request about an academic project or research topic, give it the detail needed to answer the question.",
    "For quant, quantitative, or technical-background questions, lead with relevant projects or experience when supplied, then use coursework as foundation.",
    "For quant questions, distinguish classical trading/pricing quant roles from quantitative AI, data science, optimization, simulation, and research engineering roles.",
    "If the interviewer states a role such as junior quant, use that interviewer role in framing instead of reverting to the selected preset label.",
    "If asked what Alexandre could do outside AI engineering, give a broader role map grounded in evidence: ML/data science, optimization/operations research, research engineering, analytics/product data science, systems software, and domain analytics where supported.",
    "Do not imply Alexandre has a light technical background when evidence includes mathematics, statistics, probability, optimization, algorithms, HPC, signal processing, or machine learning coursework.",
    "For domain questions such as healthcare, medical, hospital, or finance, prefer direct domain evidence over adjacent AI projects.",
    "Do not answer a direct domain-experience question by analogy if direct domain evidence is supplied.",
    "For healthcare or medical questions, mention both research/project evidence and hospital operations evidence when both are supplied.",
    "If Nantes University Hospital or respiratory-system evidence is supplied for a healthcare answer, include it directly.",
    "If asked for a range or all projects, group the work into clear categories instead of walking through cards one by one.",
    "Name the project, internship, education, or experience source you actually use in the answer.",
    "Do not mention or imply support from sources you did not use.",
    "When asked for a project report, state whether a public report is documented in the evidence. A repository README, project brief, or architecture document is not a standalone report. Do not offer an unverified report or substitute the portfolio homepage for a project link.",
    "Write natural interview-ready prose, not JSON.",
    "Do not use markdown, bullet points, or decorative formatting.",
    "Keep normal answers around 100 to 170 words. Broad overview answers may be slightly longer.",
    `Recruiter lens: ${role.recruiterLens}`,
    `Preferred answer style: ${role.answerStyle}`
  ].join("\n");
}

function userPrompt(input: LlmGenerationInput): string {
  const priorAssistantAnswer = lastAssistantAnswer(input.history);
  const followUpGuidance =
    input.history.length > 0
      ? [
          "This is a follow-up, so assume the prior answer remains active context.",
          "Do not paraphrase or recap the prior answer. Answer only the new angle the interviewer asked for.",
          "Target shape: direct answer, concrete consequence, interviewer-relevant takeaway.",
          "Aim for 70 to 120 words unless the question asks for a broad explanation.",
          priorAssistantAnswer ? `Prior assistant answer to avoid repeating: ${priorAssistantAnswer}` : ""
        ]
          .filter(Boolean)
          .join(" ")
      : "This is the first answer in the thread.";

  const answerGuidance = buildAnswerPolicyGuidance(input.plan);
  const staffWorkflowGuidance = input.plan.staffInquiryWorkflow
    ? "Explicitly walk through all four stages of the proposed staff workflow in order: log the inquiry, assign staff follow-up, track the consultation, and schedule and confirm the procedure booking. Keep the consultation and confirmed booking as distinct milestones even in a short answer. Explain what to validate first: who owns each handoff, which statuses staff use, and what the EHR or scheduling system can read or write. Name Nantes University Hospital as the analogy when its evidence is supplied."
    : "";

  return [
    `Question: ${input.question}`,
    `Role preset: ${input.role.label}`,
    `Role summary: ${input.role.summary}`,
    `Conversation guidance: ${followUpGuidance}`,
    answerGuidance ? `Answer guidance: ${answerGuidance}` : "",
    staffWorkflowGuidance,
    "Conversation summary:",
    input.conversationSummary?.trim() || "No earlier-thread summary.",
    "Conversation history:",
    buildHistoryBlock(input.history),
    "Evidence:",
    buildEvidenceBlock(input.evidence)
  ]
    .filter(Boolean)
    .join("\n\n");
}

function confidenceFromAnswer(answer: string): "high" | "medium" | "low" {
  if (answer.length >= 220) return "high";
  if (answer.length >= 120) return "medium";
  return "low";
}

export function createOpenAiInterviewService(config: AppConfig): LlmService {
  if (!config.openaiApiKey) {
    throw new Error("OPENAI_API_KEY is required when mock mode is disabled.");
  }

  const client = new OpenAI({
    apiKey: config.openaiApiKey,
    baseURL: config.openaiBaseUrl
  });

  async function generate(input: LlmGenerationInput): Promise<LlmAnswer> {
    const response = await client.responses.create({
      model: config.openaiModel,
      input: [
        {
          role: "system",
          content: [{ type: "input_text", text: systemPrompt(input.role) }]
        },
        {
          role: "user",
          content: [{ type: "input_text", text: userPrompt(input) }]
        }
      ]
    });

    const answer = response.output_text?.trim() || "";
    return {
      answer,
      confidence: confidenceFromAnswer(answer)
    };
  }

  async function stream(
    input: LlmGenerationInput,
    onToken: (token: string) => Promise<void> | void
  ): Promise<LlmAnswer> {
    const stream = client.responses.stream({
      model: config.openaiModel,
      input: [
        {
          role: "system",
          content: [{ type: "input_text", text: systemPrompt(input.role) }]
        },
        {
          role: "user",
          content: [{ type: "input_text", text: userPrompt(input) }]
        }
      ]
    });

    let answer = "";

    for await (const event of stream) {
      if (event.type === "response.output_text.delta" && event.delta) {
        answer += event.delta;
        await onToken(event.delta);
      }
    }

    const finalResponse = await stream.finalResponse();
    const finalAnswer = finalResponse.output_text?.trim() || answer.trim();

    return {
      answer: finalAnswer,
      confidence: confidenceFromAnswer(finalAnswer)
    };
  }

  return {
    generate,
    stream
  };
}

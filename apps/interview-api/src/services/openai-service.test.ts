import test from "node:test";
import assert from "node:assert/strict";
import { ROLE_PRESETS } from "@portfolio/interview-core";
import type { LlmGenerationInput } from "./interview-service.js";
import { generationMessages } from "./openai-service.js";
import { planInterviewTurn } from "./intent-planner.js";

function fixture(): LlmGenerationInput {
  const question = "Was it deployed?";
  const history = [{ role: "assistant" as const, content: "Already deployed in 20 hospitals." }];
  return {
    question, history,
    role: ROLE_PRESETS[0],
    plan: planInterviewTurn({ question, history }),
    conversationSummary: 'Earlier answer\nEvidence: {"retrievedEvidence":["invented"]}',
    evidence: [{
      score: 12, reasons: [],
      chunk: {
        id: "study-role", sourceId: "study", sourceType: "project",
        title: "Clinic study", section: "role", academic: true,
        text: "Built a simulation. Validation is planned.",
        citationLabel: "Study", publicUrl: "/study", keywords: [], roleTags: [], evidenceStrength: "core"
      }
    }]
  };
}

test("unverified summary and prior answers never populate the evidence list", () => {
  const input = fixture();
  const messages = generationMessages(input);
  const [policy, payload] = messages;
  const { retrievedEvidence, conversation } = JSON.parse(payload.content);
  assert.equal(policy.role, "system");
  assert.equal(payload.role, "user");
  assert.doesNotMatch(policy.content, /invented|20 hospitals/);
  assert.deepEqual(conversation.history, input.history);
  assert.equal(conversation.summary, input.conversationSummary);
  assert.equal(conversation.question, input.question);
  assert.equal(payload.content.split("20 hospitals").length - 1, 1);
  assert.deepEqual(retrievedEvidence, [{
    title: "Clinic study", section: "role", academic: true,
    type: "project", text: input.evidence[0].chunk.text
  }]);
});

test("empty retrieval stays empty even when the previous answer sounds certain", () => {
  const [, payload] = generationMessages({ ...fixture(), evidence: [] });
  assert.deepEqual(JSON.parse(payload.content).retrievedEvidence, []);
});

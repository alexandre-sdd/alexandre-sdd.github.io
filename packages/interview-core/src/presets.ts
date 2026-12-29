import type { RolePreset, SeededQuestion } from "./types.js";

export const DEFAULT_ROLE_ID = "auto";

// UI choices are optional. A preset never supplies evidence or changes retrieval.
export const ROLE_PRESETS: RolePreset[] = [
  {
    id: "auto",
    label: "Open conversation",
    summary: "Follow the visitor’s interests without assuming a target role."
  },
  {
    id: "ai-engineer",
    label: "AI Engineer",
    summary: "Grounded product builder for LLM systems, APIs, and end-to-end AI workflows."
  },
  {
    id: "ml-engineer",
    label: "ML Engineer",
    summary: "Applied ML candidate with production data workflows, anomaly detection, and modeling depth."
  },
  {
    id: "research-engineer",
    label: "Research Engineer",
    summary: "Bridges mathematical rigor, experiments, and implementation across AI and operations research."
  },
  {
    id: "product-data-scientist",
    label: "Product / Data Scientist",
    summary: "Builds decision-support tools with a strong eye for product framing and stakeholder value."
  },
  {
    id: "optimization-analytics",
    label: "Optimization / Analytics",
    summary: "Operations research and planning candidate with optimization, scheduling, and simulation depth."
  }
];

export const SEEDED_QUESTIONS: SeededQuestion[] = [
  {
    id: "ai-depth",
    label: "AI depth",
    question: "What should I take as your strongest AI engineering signal?",
    roleIds: ["ai-engineer", "ml-engineer"],
    intent: "technical"
  },
  {
    id: "system-design",
    label: "System design",
    question: "Walk me through one AI system as if I were evaluating architecture: inputs, orchestration, failures, and output.",
    roleIds: ["ai-engineer", "ml-engineer"],
    intent: "technical"
  },
  {
    id: "failure-handling",
    label: "Failures",
    question: "Pick one failure mode you actually had to design around. What did you change?",
    roleIds: ["ai-engineer", "ml-engineer", "research-engineer"],
    intent: "technical"
  },
  {
    id: "stakeholder-example",
    label: "Stakeholders",
    question: "Give me an example where stakeholder constraints changed your technical plan.",
    roleIds: ["product-data-scientist", "ml-engineer", "optimization-analytics"],
    intent: "behavioral"
  },
  {
    id: "shipping-fast",
    label: "Shipping fast",
    question: "Tell me about a time you shipped something quickly without sacrificing too much quality.",
    roleIds: ["ai-engineer", "product-data-scientist"],
    intent: "behavioral"
  },
  {
    id: "best-fit",
    label: "Best fit",
    question: "If I only remember one reason you fit this role, what should it be?",
    roleIds: ["ai-engineer"],
    intent: "role-fit"
  },
  {
    id: "compare-projects",
    label: "Compare projects",
    question: "Compare two of your projects that show different sides of your technical profile.",
    roleIds: ["ai-engineer", "research-engineer", "product-data-scientist"],
    intent: "comparison"
  },
  {
    id: "data-quality",
    label: "Data quality",
    question: "Tell me about your most production-relevant data quality or anomaly detection work.",
    roleIds: ["ml-engineer", "product-data-scientist"],
    intent: "technical"
  },
  {
    id: "optimization-tradeoffs",
    label: "Optimization tradeoffs",
    question: "Which project best shows how you think about optimization or scheduling tradeoffs?",
    roleIds: ["optimization-analytics", "research-engineer"],
    intent: "technical"
  },
  {
    id: "research-rigor",
    label: "Research rigor",
    question: "Describe a project where experimental rigor mattered as much as implementation.",
    roleIds: ["research-engineer"],
    intent: "technical"
  },
  {
    id: "ambiguity",
    label: "Ambiguity",
    question: "Tell me about a time you operated with incomplete information or evolving requirements.",
    roleIds: ["ai-engineer", "product-data-scientist", "optimization-analytics"],
    intent: "behavioral"
  },
  {
    id: "future-growth",
    label: "Growth edge",
    question: "What technical area are you actively improving right now, and which of your projects shows that direction?",
    roleIds: ["ai-engineer", "research-engineer", "ml-engineer"],
    intent: "role-fit"
  }
];

export const ROLE_PRESET_MAP = new Map(ROLE_PRESETS.map((preset) => [preset.id, preset]));

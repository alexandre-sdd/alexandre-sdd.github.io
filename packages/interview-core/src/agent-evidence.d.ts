// Shared browser module, imported without bundling Node code into the site.
declare module "*/interview/agent-evidence.js" {
  export function agentEvidence(scores: unknown): Record<string, string[]>;
  export function agentFacts(scores: unknown): string[];
}

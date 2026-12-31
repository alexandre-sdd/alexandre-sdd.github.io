import { createHash } from "node:crypto";
import type { KnowledgeFact, PortfolioContent } from "./types.js";

// These fingerprints are review checkpoints, not model scores. When a source,
// actor, quantity or translation changes, check *both* passages against the
// approved source before updating that record's fingerprint in this table.
const reviewed: Record<string, string> = {
  "experience:0": "692425c26820ca4e5548",
  "experience:1": "3664963ec1c991ad812d",
  "experience:2": "8efa803a536fc0ce6ff4",
  "experience:hospital-flow": "d7c44293ea849ba02aa3",
  "experience:hospital-scheduling": "90ba92aface329894607",
  "experience:hospital-respiratory": "49fb263167726638829d",
  "experience:3": "423e585525a076db0826",
  "experience:4": "e03ed9364c255ede14b1",
  "experience:sales-forecast": "2513c95a26c71814b404",
  "case-study:forvia-camera-radar-fusion-prototype:summary": "eea1b81f96ffef417abb",
  "project:emerging-market-fx-forecasting:summary": "0fade5d858c61c62eb87",
  "project:nba-scheduling:summary": "bd1b773742535821c271",
  "project:tomorrow-you:summary": "97db48583b492347894b",
  "project:ai-lexandre:summary": "e5c3eb0f4b9d496ec21e",
  "education:0": "423d47e3ac557e4240d6",
  "bio:curiosity": "2cd663e8c4b6708072d4",
  "bio:early-ai": "2c38aebe437a930cfc96",
  "bio:first-builds": "6c72323a4d964d07108d",
  "bio:engineering": "d2265e8ce22907c4ac57",
  "bio:diploma": "e7adc83396d4ab5f68a2",
  "bio:pivot": "f2b941a5a7b8ad8e91a4",
  "bio:museum": "41bd4212d8560708c9d3",
  "bio:railway": "0a0c2bfac0598de71a2c",
  "bio:economics": "aee31659c29e58525768",
  "bio:club": "c8def9ae99de4b72e840",
  "bio:fair": "bc07fda9f5d39c61d7af",
  "bio:leadership": "15d8835ca21af1d2aec3",
  "bio:feedback": "35bb1b87b283aec82cda",
  "bio:columbia": "936debb3eec29592af99",
  "bio:new-york": "d9f9a18a8abd3b821298",
  "bio:career": "eb6800083dcfad44ef8f",
  "bio:environment": "d63193cf6d335caea07e",
  "bio:entrepreneurship": "121a719050e017f3bd91",
  "bio:ai-outlook": "2c07a0cec4ca62c90380",
  "bio:outside-work": "5c7425987daf8bc296a1",
  "bio:working-style": "4d5baa05abb6613be10b",
  "bio:hospital-discovery": "d0d785c359793b0c9bc5",
  "bio:hospital-handoff": "ae15ac9c04918214a7e9",
  "bio:craft-build": "e9973eac0b17b9c0370c",
  "bio:craft-discussions": "c1bab0faf377120557e8",
  "bio:craft-review": "a18002ff2addfbe80c81",
  "bio:craft-rollout": "3c912b53f866df60756b",
  "bio:mentoring": "61d286596ebb52aa99f5",
  "bio:management": "f4572ff59085752702e2",
  "bio:madrid": "11ce135dd47577849edc",
  "bio:locations": "17a1e6d097a3c807352d",
  "bio:ratatouille": "407177f1311d439d3937"
};

export function reviewFingerprint(fact: KnowledgeFact, content: PortfolioContent) {
  const [type, key] = fact.sourceId.split(":");
  let source: unknown;
  if (type === "experience") {
    const index = key.startsWith("hospital-") ? 2 : key === "sales-forecast" ? 4 : Number(key);
    source = content.experience[index];
  } else if (type === "project") source = content.projects.find(p => p.id === key);
  else if (type === "case-study") source = content.caseStudies.find(p => p.id === key);
  else if (type === "education") source = content.education[Number(key)];
  if (fact.origin === "portfolio" && !source) throw new Error("Missing portfolio source for " + fact.id);
  return createHash("sha256").update(JSON.stringify([fact, source])).digest("hex").slice(0, 20);
}

export function requireReview(facts: KnowledgeFact[], content: PortfolioContent) {
  for (const fact of facts) {
    if (!fact.public || !fact.en.trim() || !fact.fr.trim() || reviewFingerprint(fact, content) !== reviewed[fact.id]) {
      throw new Error(`Review both English and French passages for ${fact.id} before rebuilding the interview.`);
    }
  }
}

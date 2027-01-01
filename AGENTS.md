# AI-lexandre development

Read docs/agent/STATUS.md and recent docs/agent/events.jsonl first. Preserve unrelated local edits.
Record each change, failure, fix and outstanding issue as a new JSON line with v, at, event,
scope and a short summary. Never rewrite history. Reference the Git revision for exact patches.
Use node scripts/agent-check.mjs test (or build:api, test:browser) to log runs.
A start without a finish means interrupted or unknown. Distinguish clean exports, dirty
working trees, simulated transport and live providers. Update STATUS.md at handoff.
Keep credentials, prompts, responses and raw provider errors out of the ledger.

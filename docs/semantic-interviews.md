# A conversation grounded in a public record

The published work changes infrequently. A visitor’s question can change every turn. The earlier interview assigned one of a few occupational categories and chose projects using overlapping rules in the browser, API and ranker. It also tried to reconstruct the recruiter’s needs from keywords. The same words could be part of a vacancy, an exclusion or a correction.

## Execution

This diagram describes [V3.1](v3-1.md), following the [reviewed V3 freeze](native-review.md). The [frozen results](semantic-results.md) describe the earlier compatibility run.

```mermaid
flowchart TD
    V[Visitor] --> D{Local dispatch}
    D -->|explicit controls| UI[Links and recorded demonstrations]
    UI -->|separate navigation| LAB[Simulation lab]
    D -->|private| P[Local guard and explicit return]
    P -->|authorized local check only| MAC[Mac free/busy and form review, no submission]
    D -->|public exchange| H{Compatible service?}
    H -->|mismatch| X[Keep draft locally and show service notice]
    H -->|native or approved private relay| M[Complete recent pairs and numbered visitor statements]
    M --> S[Validate schema and privacy]
    C[Public portfolio and archived benchmark scores] --> I[Provenance-bearing records and local vectors]
    S --> R[Independent and contextual searches]
    I --> R
    R --> F[Weighted reciprocal ranks and source diversity]
    F --> N[Native API with chronology and source summaries]
    N --> G[One structured Responses generation]
    G --> Q[Identify independent requests and keep dependent claims together]
    Q --> E[Check visitor constraints, arithmetic, units and source sentences by group]
    E --> T[Assemble supported groups and identify gaps]
    T --> W[Validate the complete answer and filter citations and suggestions]
    W --> A[One checked answer over SSE, then citations and metadata]
    A --> V
    F --> B[Private compatibility bridge, bounded notes]
    B --> L[Existing Railway interview service, separate retrieval and policy]
    L --> O[Remote SSE and local citation warnings]
    O --> V
```

The first semantic evaluation exercised the compatibility path. The [later native evaluation](native-evaluation.md) predates the reviewed freeze. The deployed service exposed no raw model endpoint. The current browser requires a matching native protocol and automatic role before the first POST. Only the explicit legacy private preview can use the older service, with confirmation per reply. Never assume that the service trusted, selected or even used a hint. A remote source chip is distinct from a local candidate. The controlled API tests use injected responses. No model weights were trained. The development agents are independent reviewers, builders, interviewers and judges. None runs in the product.

## Retrieval and memory

- One exact scan over normalized 384-dimensional vectors is enough here. The installer verifies the quantized multilingual E5 small ONNX revision and tokenizer by digest. Vectors are keyed by encoder revision and passage text. No query caching, external embedding service or vector database.
- For each question, fuse E5 cosine and BM25 ranks at weights 2 and 1, using 1/(10 + rank). A secondary search adds previous visitor wording and verified source titles at weight 0.35. This approximates a contextual rewrite without another generation. A source contributes up to two passages. For callbacks the tail can carry two distinct cited sources. The first result stays competitive on new topics. A source match cannot certify that a particular claim is supported.
- The API adds dated profile records and project summaries. Only corpus entries may supply candidate facts. The model selects evidence, labels relevant visitor turns and proposes follow-ups in the same response. Labels are inferences about specific turns. No generated description is promoted to the factual record. The default focus is neutral. Selecting a role in the UI is advisory.
- Four public pairs fit the recent window, up to 2,000 characters per message. Earlier statements are retained verbatim up to 32 entries and 12,000 characters. With overflow, preserve the opening, updates, rare overlapping terms and adjacent qualifications. Prefer up to two recent correction or exclusion hints under pressure. Carry the newest cited source set across uncited follow-ups inside the recent window. Expose omissions. The compatibility path fits complete statements and public hints into 1,600 characters, with the original question unchanged. Native structured labels are unavailable through the deployed orchestrator. A screened generated reply leaves only its eligible visitor statement. Explicitly private and interrupted exchanges never enter this journal.
- No task-specific classifier, project synonyms, career routing, role-to-project lists or conditional instruction library. Local rendering, replay IDs, role controls and privacy checks are intentionally deterministic. The private sequence remains isolated until an explicit return. Free-text recognition is heuristic. The model cannot invoke the calendar service. No automatic stream retries. Connection checks and offline previews are labeled separately.
- Native portfolio claims reference numbered sentences. A missing source triggers uncertainty. Independent supported answers can survive a failed claim. Date, quantity and unit checks can reject a paraphrase. The checker no longer substitutes a source quotation for an unsupported claim. The optional local classifier can allow strongly supported paraphrases and flag contradictory restatements or proposals. The legacy bridge can only warn after receiving the answer. These checks cannot establish entailment or catch every misattribution. Prior model errors can still bias a follow-up. Native text waits for validation of the entire answer. Legacy SSE previews remain provisional until completion. An interruption excludes both turns from future memory.

## Reproduction

Use Node 25 and `ONNXRUNTIME_NODE_INSTALL=skip npm ci` for CPU installation. Run `npm run setup:embeddings` or append `-- --from DIR` with a verified offline copy. For the optional multilingual statement checker, run `npm run setup:verifier` with the same offline option if needed. Without its verified assets, the native path uses exact evidence, attributed English excerpts or uncertainty. Then run `node scripts/agent-check.mjs build:api`, `node scripts/agent-check.mjs test`, `node scripts/agent-check.mjs test:booking` and `npm run benchmark:retrieval`. Set `INTERVIEW_EMBEDDINGS=off` for the lexical control. The model files, generated index, private reports and raw answers stay outside Git. Verify RSS and cold start with the actual container limit. A missing encoder degrades retrieval and is reported in the response.

## Frozen protocol

Record a clean commit, artifact digest, model health and both corpus versions before the first holdout question. The historical brokers in scripts/evaluation accept one synthetic question per turn. The native run used a separate 100-request ceiling and the legacy broker used the limits below. Both budgets are closed. An exclusive writer flushes a reservation before every generation request, up to 15 per conversation and 150 overall, including interruptions. There are no refunds or automatic retries. Never start the live broker without a separate authorized budget. Local actions count as turns only. Provider-internal retries and billing are not observable.

Interviewer agents get one fictional brief after freeze and see only their own thread. No restarts, forks, or tuned retests. Separate judges read the full exchanges before retrieval diagnostics. Compare a final reply with the earlier final-only assessment separately from the whole conversation. Mark untested items N/A. Use 0 for material failure, 1 for mixed and 2 for strong performance in factual accuracy, coherence, suitability analysis, retention, follow-ups, handling of corrections, uncertainty, clarity, avoiding repetition, relevant evidence, confidence and likelihood of progression. Record role mismatch separately. A poor job match alone does not fail a conversation.

A pass answers the brief consistently with support. Partial means a useful exchange with a gap or repaired error. A material misrepresentation, consequential unresolved reversal or privacy breach fails the conversation. Cite turn numbers and the published evidence for factual objections. Keep failures even when repaired. Compare controlled retrieval and memory fixtures separately from qualitative judgments across different conversations. Report latency from request to completion, attempts, origin and returned usage only.

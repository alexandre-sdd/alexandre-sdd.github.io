# Native interview evaluation · 29 December 2026 UTC

**Hold deployment.** Eight interviews were useful with gaps and two failed. None passed end to end. Reviewers found fewer unsupported claims and better handling of corrections than in the [previous evaluation](semantic-results.md). Repetition increased and several visitors struggled to get a direct answer.

## What ran

The [native implementation](semantic-verification.md) at `717f332` was unchanged in the frozen evaluation revision `d6345b14fad374d82d84836ff1f86c81d6a37c41`. The latter adds the [local runner](../scripts/evaluation/native.mjs). The API build and 105 application checks passed before the live run. A separate simulated broker check exercised the queue without a provider request.

Ten isolated agents started with fictional backgrounds and no portfolio facts. Each chose its next question after reading the delivered answer. Six conversations ran in English and four in French. Three independent agent judges split the conversations, one judge per case, using the previous rubric, published corpus and transcripts. Interviewer impressions are separate from ratings. No human panel or inter-rater agreement measurement was available.

1. Local dispatch and public conversation memory processed each visitor turn. Three calendar handoffs ended locally.
2. Fastify injection exercised the native streaming route, automatic role and multilingual E5 plus BM25 retrieval on corpus `content:7a927fd6a5bb`. The runner bypassed browser rendering and public HTTP infrastructure.
3. The SDK sent one direct Responses request per model turn. All 74 returned HTTP 200 with snapshot `gpt-5.4-mini-2026-03-17`. The shared ledger counted requests before dispatch. No retries, extra paid checks or substitutions. The broker closed at 74 of 100.
4. The runner compared assembled stream text with each final payload. Visitors saw the checked result. A reply could contain a locally substituted quotation or refusal. No Railway calls, production changes, live calendar access or bookings occurred.

## Comparison

The earlier cohort used local semantic hints with legacy Railway orchestration at `dbd84ed`. That service applied an AI Engineer default and reported a model alias. The questions, reviewers and execution environments differ. These counts describe the two cohorts and cannot isolate a causal effect. The [controlled offline replay](semantic-verification.md) separately tested historical context and dispatch.

| Measure | Previous | Native |
|---|---:|---:|
| Turns / provider requests | 78 / 76 | 77 / 74 |
| Local calendar false positives | 2 | 3 |
| Whole pass / partial / fail | 0 / 2 / 8 | 0 / 8 / 2 |
| Final pass / partial / fail | 3 / 2 / 5 | 3 / 5 / 2 |
| Unsupported claims, flagged turns | 28 | 4 |
| Lost context | 19 | 11 |
| Wrong role | 3 | 0 |
| Repetition | 22 | 29 |
| Contradictions | 13 | 6 |
| Successful corrections / opportunities | 21 / 51 | 30 / 44 |
| Earlier visitor statements available across model turns | 242 / 262 | 242 / 242 |
| Strong evidence relevance ratings | 2 | 2 |
| Strong visitor confidence ratings | 0 | 1 |
| Median words | 118.5 | 133 |
| Median / p95 completion, ms | 1,770.5 / 2,394 | 1,766 / 2,738 |

Issue categories overlap. Availability counts earlier visitor turns in recent exchanges and the older journal. The model still missed corrections. The parcel delivery discussion recovered after a challenge to historical replay. The orchestra visitor had to repeat a correction. Judges rated interview progression strong in one case, mixed in three, weak in three and inapplicable in three.

The native median to first provider delta was 509 ms, including preparation. Structured output and local verification can delay visible text. Completion includes local processing and excludes interviewer time and queueing. The provider reported 363,339 input tokens, zero cached and 25,167 output. At [listed standard rates](https://developers.openai.com/api/docs/models/gpt-5.4-mini) of $0.75 per million input and $4.50 per million output, the estimate is $0.3858 before credits or taxes. Actual charges and prior usage are unavailable.

## Priorities before another freeze

1. **Unsupported assurances and identity.** Case 8 implied an absolute privacy guarantee and blurred who was speaking. Review which generated recommendations and self-descriptions bypass evidence checks. Preserve a clear assistant identity.
2. **Calendar intent and recovery.** Cases 4 and 8 triggered booking during operational hypotheticals. Case 4 remained stuck after correction. Require clear action intent and allow a safe return without forwarding private exchanges.
3. **Language and brevity.** The verifier reported 39 extractive replies, 29 direct, five scored paraphrases and one withheld. Thirteen of 29 French model turns took the extractive path. English source passages, recaps and disclaimers frustrated visitors. Test shorter verified statements in the requested language. An extractive label alone cannot establish that the proposed paraphrase was false.
4. **Applying changed assumptions.** In case 10 the assistant calculated initial profit correctly but missed that the next acquisition would cost $37.50 against $35 contribution. Evaluate whether the response actually resolves the revised decision and follows the requested format.

No post-holdout tuning or paid retests. Preserve this cohort for diagnosis and use new visitors for the next release decision.

## Private evidence

The sibling archive `../AI-lexandre-interviews/native/` contains the manifest, request ledger, ten transcripts, rubric, interviewer reactions, judgments, metrics and interactive report. From this worktree, `python3 ../AI-lexandre-interviews/native/compare.py` rebuilds the report offline using the frozen corpus and previous archive. It checks request identities, model, protocol, cited evidence IDs and quoted spans. Offline Chrome verification matched all 77 questions and replies and checked navigation and layout at 375 and 1280 pixels. Keep the archive and local credentials outside Git.

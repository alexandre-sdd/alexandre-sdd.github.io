# What better retrieval changed in AI-lexandre

**Hold deployment.** The new ranker found relevant public records more often, and the request builder kept more of the earlier conversation. The live compatibility path still made consequential mistakes. We did not establish an improvement in answer quality. The new native generator still needs real inference.

The [architecture and protocol](semantic-interviews.md) show where the two execution paths diverge. The local branch starts at adaptive baseline `ad28323`, with the redesign at `861d3a2` and the implementation frozen at `dbd84ed7a30f69b5c4bfba01cf9f2a2349df7c8f`. The latter revision predates the new visitors, questions and replies. The evaluation ran on 29 December 2026 UTC. This document records findings after the freeze. No runtime changes, retests with paid inference, bookings or deployments followed the holdout.

## Why the implementation changed

The earlier browser, API planner, ranker and answer policy each tried to infer a role or subject. If a visitor mentioned an opening in order to exclude it, several layers could independently treat it as a preference. Removing just the browser rules would have left the same failure mode in the API.

- The branch removes browser evidence routing, inferred job categories, entity aliases, project-specific retrieval policies, conditional answer instructions and canned substantive fallbacks. Explicit UI focus and document links remain available.
- The API searches the public corpus directly. A second search adds the previous question and verified reference titles. Weighted reciprocal ranks preserve strong term matches and multilingual similarity. A per-source cap leaves space for alternatives. A reranked tail can carry two earlier sources. Topic changes can still bring stale sources along.
- Four recent public exchanges stay intact. Earlier visitor statements retain their order and wording, including negations. A bounded journal records omissions. The native generator can label visible statements as openings, requirements, exclusions, corrections or other conversational cues. These labels are interpretations. Prior answers never become portfolio records.
- One native structured call interprets the request, selects evidence and proposes the answer and follow-ups. This avoids separate paid planning and verification calls. Citation validation checks membership in the supplied evidence. Numeric, date and consistency warnings have limited scope. They cannot establish personal ownership, intent or causation.
- Deterministic controls still handle schemas, input limits, private handoffs, explicit actions, recording navigation, lab isolation, timeouts, source identity and budget accounting. Generated text cannot operate a calendar. Private controls remain local, public demonstrations replay recordings and simulation stays in the lab.

No weights were trained. The implementation uses local CPU embeddings and scans a small index in memory. There is no paid embedding service or vector database.

## What was measured offline

The 40 development queries pair 20 English needs with French equivalents. A hit means that at least one of the first K records belongs to the expected source group. A related section can count even if it cannot support the answer. These fixtures informed development and are separate from the live interviews.

| Search over 40 queries | Top 1 | Top 3 | Top 6 | Top 8 |
| --- | ---: | ---: | ---: | ---: |
| BM25, initial corpus | 12 | 19 | 21 | 22 |
| Cached all-MiniLM-L6-v2, initial corpus | 22 | 30 | 31 | 32 |
| MiniLM and BM25, equal weights | 22 | 30 | 34 | 34 |
| Multilingual E5 small, initial corpus | 28 | 31 | 39 | 40 |
| E5 and BM25, equal weights | 26 | 33 | 35 | 37 |
| E5 and BM25, 2 to 1, initial corpus | 29 | 34 | 37 | 40 |
| E5 alone, frozen corpus | 28 | 31 | 39 | 40 |
| Frozen hybrid | 30 | 33 | 37 | 40 |
| Frozen lexical fallback | 12 | 19 | 21 | 23 |

E5 alone was strongest at six. Hybrid ranking placed more target groups first and in the top three, tied at eight and retained exact lexical matches. Early ranks matter when only a few excerpts fit. The frozen hybrid found 19/20 English and 18/20 French targets at six. At one the split was 18/20 and 12/20. French first-result quality needs more work. Even with no prior history, only 34/40 requests carried an expected excerpt or dated record in the legacy notes. Including labels alone raised this to 35.

| Controlled comparison | Adaptive | Frozen |
| --- | ---: | ---: |
| API source hit in first six | 13/40 | 37/40 |
| Earlier visitor statements retained verbatim | 287/302 | 302/302 |
| Complete latest four pairs when longer history existed | 9/20 | 20/20 |
| Automatic AI Engineer defaults without a visitor role hint | 109/150 | 0/150 |

The API comparison used identical questions and each version’s own index. Repeating the new ranker on the old 171 records also produced 37/40 at six. Memory measurements replay the archived 150 inputs with the original resets and forks, counting each earlier statement once per request. All 302 survived both local selection and the bridge on that dataset. The result describes availability to the downstream service. It cannot establish comprehension or general privacy behavior.

Local CPU benchmark with the generated index on disk measured 753 ms for the first query, 4.56 ms warm median, 10.79 ms warm p95 and about 662 MiB process RSS. The model revision is `761b726dd34fb83930e26aab4e9ac3899aa1fa78` for quantized multilingual E5 small. Installation verifies file digests. Railway container capacity, model packaging and cold start remain untested. Missing assets cause a visible lexical fallback.

## What actually ran live

Ten isolated interviewer agents started from fictional briefs without portfolio facts. They chose the next turn after each actual reply. Four separate evaluators each read two or three complete transcripts and examined public evidence before seeing any retrieval diagnostics. One judge assessed each interview. The archive contains 90 exact excerpts with explanatory notes, source IDs where applicable, the interviewer reactions and twelve dimensions per case. Quotes and IDs were checked against the archive and local records. The judgments are qualitative. They have no human panel or inter-rater calibration.

The private broker passed the original question, recent messages and bounded notes to the existing Railway interview endpoint. It reserved one request before each POST. The deployed service performed its own retrieval and generation. Health reported `gpt-5.4-mini`. Every remote completion reported OpenAI mode. No per-response snapshot, usage, internal provider call count or price was returned. There was no authorized direct model route for the native structured call.

| Component | Observation |
| --- | --- |
| Frozen artifacts | SHA-256 `ab3f956ba0a46cf28d21c5a812e2b64e47937f1b48ee7006443cc6ac995a9d14` |
| Local public index | `content:7a927fd6a5bb`, 173 records |
| Deployed index | `content:1365000f5760`, 163 records |
| Generation budget | 76/150 reserved, 76 completed, 5–10 per interview, no retries |
| Local turns | 2 private-mode notices, no model request or calendar action |
| Role | No default sent locally. Deployed metadata returned AI Engineer 76/76 |
| Ranked ID overlap | 55/76 lists shared a record. Only 3/76 shared the first record |
| Direct native generation | Injected responses and simulated streams only |

No evidence establishes which hint the deployed service used. ID agreement also cannot tell us whether two different sections convey the same fact. In an offline reconstruction using the actual prior answers, all 76 local rankings and hints reproduced. On 52 public turns where a judge cited portfolio evidence, the judge and the local top ten shared at least one ID on 27 turns. Including native chronology and summaries yielded 33. Sent excerpts shared an ID on 12, remote retrieval on 28 and returned citations on 19. Judges chose records after reading the answers and sometimes supplied counterevidence. This exploratory overlap is unsuitable as a retrieval accuracy score.

## Outcomes and comparison

| Measure | Previous adaptive exercise | Frozen compatibility path |
| --- | --- | --- |
| Whole conversations | Unscored | 0 pass, 2 partial, 8 fail |
| Final reply only | 5 pass, 2 partial, 3 fail | 3 pass, 2 partial, 5 fail |
| Railway attempts / completed | 150 / 149 | 76 / 76 |
| Completion median / p95 | 1,553 / 2,298 ms | 1,770.5 / 2,394 ms |
| Median request characters | 2,122 | 5,125 |
| Median / p95 response words | 56 / 72 | 118.5 / 162 |
| Input tokens, output tokens and cost | Unavailable | Unavailable |

The earlier ten scenarios mixed seven build labels, 24 restarts and 19 forks. The holdout comprised 78 turns in ten histories without resets. Interview 8 resumed after a pause with the same history. Different visitors, judges, harnesses and contexts preclude a causal comparison. The newer answers were longer and the final-only split was weaker. The earlier assessment did not code every turn, so there is no comparable earlier count for each type of mistake.

Timing covers completed remote requests and excludes the interviewer and the broker queue. Current local preparation took 25 ms median and 36 ms p95. Dispatch through completion including network took 1,743 ms median and 2,355 ms p95. Each generation turn consumed one observable Railway request. Two local turns consumed zero. Word counts split on whitespace. The reconstructed native message array measured 19,757.5 serialized characters at the median and 22,828 at p95. This was an offline size check. It excluded provider formatting and was never sent. Characters and words cannot determine token usage or cost.

The reviewers marked 28 turns with unsupported claims, 19 with context loss, 3 with role errors, 22 with repetition and 13 with contradictions. They credited 21 successful responses to 51 corrections or changes in brief. Categories overlap and each category counts at most once per turn. Only two unsupported turns coincided with any advisory warning, out of ten warned replies. A warning can concern a different claim. None of the ten received the strongest rating for clarity or natural follow-ups. Two of seven hiring judgments saw potential for a narrower screen. Five were negative. The two curious visitors and one prospective client had no hiring progression score.

| Case | Whole / last | Decisive observation |
| --- | --- | --- |
| 1. Newspaper recruiter | Fail / pass | Distinguished analytics from sales. Inferred a change in negotiation practice from the existence of dashboards. |
| 2. B2B software manager | Fail / partial | Conflated building a prototype with taking over failing customer software. Returned to a project after its exclusion. |
| 3. Museum educator | Fail / fail | Continued a job pitch and missed documented training examples after a request for a simple classroom activity. |
| 4. Bicycle repair operator | Fail / fail | Claimed staff training during a scoping engagement. Confused the customer and employee. |
| 5. Executive recruiter | Partial / pass | Eventually separated reseller data analysis from unverified direct partner contact. |
| 6. Climate software manager | Fail / fail | Treated apparent savings on an unchanged control period as a reason to approve a dashboard. |
| 7. Nonprofit recruiter | Fail / fail | Inferred impact without survey content and lost the supervision requirement. |
| 8. Accounting practice | Fail / pass | Presented a review-processing repository as an intake demonstration. Later proposed a useful synthetic test. |
| 9. Graphic designer | Partial / partial | A visual analogy helped. The visitor had to identify an over-allocation error. |
| 10. Marketplace product lead | Fail / fail | Missed marketplace interference. A deadline question then triggered private mode and trapped a clarification. |

The hospital record describes requirements and exploratory work in `experience:2` and a proposed future scheduling MVP in `experience:2:learning-evidence`. Neither establishes staff training. The reporting duties in `experience:3` establish consolidation across six countries. Direct conversations with resellers remain unverified. The HelpfulLens summary describes a Yelp review pipeline. The stated restriction in the energy case comes from the visitor, so no publication could rescue the reversed decision.

## Independent review and release priorities

Before the freeze, reviewers challenged residual routing, attribution, privacy, memory and generalization. A length threshold lost older referents on longer questions. The earlier probes recovered 8/14 English, 5/14 French and 10/14 paired references. Source-level reranking retained 14/14 on each development probe. Other pre-freeze changes separated labels from excerpts, removed added wording from the visitor question, tightened private handoffs, broadened quantity and date checks and prevented incomplete streams from entering memory. The callbacks and privacy tests influenced development. The holdout demonstrates remaining limits.

1. **High — verify truthful answers and decisions.** Test the native structured generator against an authorized real model with the same evidence and a neutral role. Inspect support for each material assertion, especially personal contributions, implied adoption and decision conditions. Never grant a source badge the authority of an entailment check.
2. **High — protect privacy and recover the brief.** The text guard excluded six public pairs from 18 subsequent requests. A seventh reply matched the filter just before the local handoff. No eligible earlier quotation was lost for summary space. Private action state needs a clearer boundary and a visible way back. Preserve the existing local isolation and test both false positives and missed private input.
3. **High — validate the actual serving path.** Align corpus versions and remove the extra orchestration layer in an isolated test environment. Check citations, mode, usage, response interruption, bilingual results, container RSS and cold start. A production rollout would be premature.
4. **Medium — improve conversational clarity.** Test short answers, owner changes, corrections and early topic switches with new nontechnical visitors. Keep the current ten conversations as regression evidence only. Version any further changes and use a fresh holdout.

## Reproduction and limits

The frozen rebuild passed 20 core, 28 API, 43 frontend and 11 booking tests, plus 19 browser cases using simulated model transport. Additional public boundary checks covered three widths, private synthetic isolation, 72 calendar frames and 14 replay runs with 186 frames. No real calendar was inspected. The previous 207 checks included tests that required particular routing, answer templates and internal planner behavior. The replacement suite is smaller. Passing it cannot imply equivalent legacy coverage.

See the [build instructions](semantic-interviews.md#reproduction). The private sibling archive `../AI-lexandre-interviews/semantic/` contains the interactive report, blind transcripts, judgments, raw exchanges, attempt ledger, manifest, controls, diagnostics and offline rebuild instructions. No conversation text is stored in this Git report. The live broker is stopped. Rebuilding the report requires no generation.

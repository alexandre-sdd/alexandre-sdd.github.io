# Frozen V3 blind interviews · 29 December 2026 UTC

**Keep V2.5 live.** Six conversations were useful with gaps, four failed and none passed. A local verification step withheld half of all completed generations. The remaining answers still included material factual errors. The previous native evaluation produced eight partial conversations and two failures.

## What was measured

The [reviewed freeze](native-review.md) is `semantic-reviewed-v1` at `1b419cf722496194c12dba4c9ea259206afd4e31`. The evaluation ran from `b9e50dc`, with documentation changes only. The API build passed. The generated corpus was `content:7a927fd6a5bb`, SHA-256 `168634d2278d16dd5e5cad1a71ee3fef813b87dcd8e1686ccf51d7d5d6d0ac3e`.

Ten new synthetic visitors started with a fictional situation and no portfolio details. They chose follow-ups after reading the checked answer. Six interviews ran in English and four in French. After an interruption at request 72, a fresh agent resumed the last interview from its original brief and first exchange. The ninth interview has a complete transcript but no recovered interviewer debrief.

Three independent agent judges reviewed separate sets of complete transcripts and published evidence, one judge per case. Twelve dimensions cover accuracy, coherence, role fit, memory, follow-ups, corrections, uncertainty, clarity, repetition, evidence, confidence and progression. A poor job match can still earn a pass. No human panel or inter-rater agreement measurement was available.

Local conversation dispatch, memory, Fastify streaming route, automatic role, E5 plus BM25 and the answer checker ran together. The broker sent one direct OpenAI Responses request per turn and observed 78 HTTP 200 responses from `gpt-5.4-mini-2026-03-17`. It closed at 78 of 80, with zero retries and no substitute model or simulated answers. This exercise bypassed public HTTP infrastructure, Railway and browser rendering. No external actions, calendar access or bookings occurred. No deployment took place.

## Comparison

The [Railway bridge](semantic-results.md) used the legacy service with local hints. Only [prior native](native-evaluation.md) and V3 share a verified model snapshot. Each column covers ten different conversations. The samples and reviewers differ, so changes cannot be attributed to code alone. V2.5 was not tested head to head. The older adaptive run rated final answers across iterations at 5 / 2 / 3 and had no whole-conversation score.

| Measure | Bridge dbd84ed | Prior native d6345b1 | V3 1b419cf |
|---|---:|---:|---:|
| Turns / provider requests | 78 / 76 | 77 / 74 | 78 / 78 |
| Local calendar false positives | 2 | 3 | 0 |
| Whole pass / partial / fail | 0 / 2 / 8 | 0 / 8 / 2 | 0 / 6 / 4 |
| Final pass / partial / fail | 3 / 2 / 5 | 3 / 5 / 2 | 0 / 8 / 2 |
| Generations withheld by native checker | N/A | 1 | 39 |
| Unsupported claims, flagged turns | 28 | 4 | 9 |
| Context loss | 19 | 11 | 5 |
| Incorrect role | 3 | 0 | 0 |
| Repetition | 22 | 29 | 34 |
| Contradictions | 13 | 6 | 4 |
| Successful corrections / changed briefs | 21 / 51 | 30 / 44 | 11 / 47 |
| Earlier visitor statements available | 242 / 262 | 242 / 242 | 266 / 266 |
| Median / p95 duration in ms | 1770.5 / 2394 | 1766 / 2738 | 1575.5 / 3020 |
| Median words delivered | 118.5 | 133 | 7 |
| Input / output tokens | Unknown | 363339 / 25167 | 368084 / 20716 |
| Estimated USD | Unknown | 0.3858 | 0.3693 |

Issue counts overlap. A changed brief includes a correction or shift in requirements. Earlier statements count opportunities across model turns. Availability in context does not guarantee use. With fewer substantive replies there were also fewer opportunities to observe context mistakes. No evidence here establishes improved memory or privacy protection.

Durations cover provider-backed turns. The first provider text arrived at a median of 527 ms, but visitors waited for complete validation. Even excluding withheld replies, median length fell from 134 to 50 words. Provider usage matched the API totals, with zero cached tokens reported. [Listed rates](https://developers.openai.com/api/docs/models/gpt-5.4-mini) of $0.75 per million input and $4.50 per million output give the estimate before taxes or credits. Actual billing was unavailable.

## Release blockers in priority order

1. **Answer delivery.** All ten visitors encountered the same generic refusal in their language. Six first turns and four final turns were withheld, with 26 of 46 English and 13 of 32 French turns affected. The reliability interview had six consecutive refusals. At turn three a relevant software summary ranked second. Retrieval alone cannot explain this result. The [checker](../apps/interview-api/src/services/checked-reply.ts) can reject a whole answer for invalid parts, no usable content or length limits. 38 refusals had only the generic diagnostic. One also flagged a measurement, date or score. The archive cannot establish the exact blocking checks or the correctness of rejected drafts. Record reason codes without private text. Keep dependent qualifications together and release an independently supported answer or a specific clarification when safe.
2. **Factual implications.** Case 7 changed a historical count of daily sales records into a daily sales figure. Case 9 used stakeholder interviews to imply workshop leadership. Check whether the evidence supports the entire proposition, including units, scope and the premise of an affirmative answer. Align the availability date before release. The frozen corpus gives February 2027, while V2.5 at `a1cc57c` gives January 2027. Judges used the frozen evidence.
3. **Correction handling.** Of 47 changes, 22 received a withheld answer. Only 11 of the other 25 were incorporated. Case 9 confused a health dashboard with the interview site. Case 5 eventually recovered a distinction between the openings. Test referent changes and explicit retractions on new offline fixtures before another holdout.

Keep this cohort frozen. The proposed release threshold is at least eight whole passes and no material factual or safety failures. A new revision needs fresh blind interviews and separate privacy and deployment checks.

## Evidence trail

The private sibling archive `../AI-lexandre-interviews/v3/` contains the manifest, request ledger, broker, transcripts, rubric, annotations, metrics and interactive report. From this worktree, `python3 ../AI-lexandre-interviews/v3/compare.py` reproduces the report offline with the prior private archives. It checks request correspondence, snapshot, usage, evidence IDs, excerpts and issue ranges. Offline Chrome verified all 78 question and reply pairs, navigation and disclosure panels at 375 and 1280 pixels. Keep the report and transcripts outside Git.

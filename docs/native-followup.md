# Post-evaluation changes to native interviews

The [native cohort](native-evaluation.md) remains frozen at `d6345b1`. Its interviewers and scores belong to that revision. This follow-up uses the ten judgments for diagnosis only. All new regression inputs are synthetic. No generation or scoring of the frozen interviews took place.

## Failure analysis

| Case | What went wrong | Design response |
|---|---|---|
| 1 | Dense evidence and a lingering negotiation frame obscured the new objective. | Select active visitor turns per reply and suppress repeated fallback quotations. |
| 2 | A blanket operational recommendation and repeated caveats weakened otherwise useful analysis. | Check advice against the latest turn independently and avoid redundant limitations. |
| 3 | Explanations overwhelmed the requested short deliverable. | Enforce a declared word ceiling and skip recaps. |
| 4 | English evidence and a false private handoff interrupted French guidance. | Keep untranslated fallback text in citations and support explicit local exit. |
| 5 | Premature matching survived until challenged. Reused CV text crowded out a concise close. | Reconsider exclusions and suppress fallback prose for compact answers. |
| 6 | A proposed historical test overlooked a changed constraint until challenged. | Bind proposals to the current turn and check feasibility using active premises. |
| 7 | Advice about competing responsibilities conflicted and missed audience constraints. | Reassess alternatives separately and preserve requested language and brevity. |
| 8 | The speaker claimed personal identity, implied guaranteed protection and triggered private mode. | Separate guide and candidate, check assurances before emission and narrow time detection. |
| 9 | A revised choice required another correction. English excerpts persisted. | Check the latest correction independently and avoid inline source substitution across languages. |
| 10 | The answer hedged instead of computing the consequence of a changed cost. | Provide a bounded calculation part based on visitor inputs and include the result in local proposal checks. |

## Execution

Public input passes through a shared browser and API privacy check. A broad period in narrative prose alone no longer starts a calendar exchange. Standalone slots, precise dated times, invitations, personal availability and private channel isolation remain. The UI consumes a standalone resume command or button locally and removes private messages. A mixed command cannot forward the private exchange. Calendar authorization is unchanged.

The native generator still makes one structured request. Its internal schema now puts a brief before the answer parts. The brief identifies active visitor turns, a word ceiling if requested and a compact delivery preference. The server validates turn references and requires the current turn. It rejects a changed brief during streaming. Generated interpretations remain transient. No new portfolio facts are written to memory.

Before emitting each part the server checks identity and assurance patterns. Non-portfolio prose also runs through a local contradiction check against the guide's authority when the verifier is available. Proposals must reference the latest visitor turn. The verifier checks the combined brief and separately the latest correction when older turns are involved. A calculation can reference selected visitor operands and constants 1 and 100. A bounded stack machine handles four arithmetic operations without executing code. The resulting equation enters the proposal premise and can appear directly in a detailed answer.

The renderer skips visitor recaps and duplicate parts. It keeps unverified translations out of the answer and preserves the source in citations. Short English quotations remain possible for detailed English replies. A response without usable text falls back to uncertainty. A requested ceiling applies to whole parts, so a long part can be omitted entirely.

## Validation limits

Offline tests exercise the SDK with simulated responses, streaming, deterministic checks and injected verifier scores. They cannot establish that the real model will select the right turns, infer the correct format, choose the correct expression, or act consistently on its result. Arithmetic uses JavaScript numbers, basic decimal normalization and no unit inference. The verifier can abstain on long inputs or when unavailable. Pattern checks can miss paraphrases or suppress legitimate discussion. Additional local scoring can affect latency. The original conversation ratings, costs and timing cannot be attributed to this version.

Keep deployment on hold pending a separately authorized blind evaluation of a new freeze.

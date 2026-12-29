# Independent review and offline freeze

**Frozen for evaluation. Keep deployment on hold.** The local annotated tag `semantic-reviewed-v1` identifies `1b419cf722496194c12dba4c9ea259206afd4e31` on `feat/semantic-interviews`. Three independent reviewers examined the [first follow-up](native-followup.md) at `a0d6f7e`. Two rechecked the implementation during integration. The [previous live cohort](native-evaluation.md) remains tied to `d6345b1`. Its scores do not describe the new build.

## Findings and changes

| Independent review | Reproduced defect | Change in the freeze |
|---|---|---|
| Privacy and local actions | Qualified availability and indirect proposals could enter public history. Discussing a subject with a time reference could pause the interview. | The shared browser and API filter distinguishes slot proposals and availability from discussion topics. A privacy pause does not authorize calendar access. Returning or clearing stops the browser polling loop. It cannot revoke a local action already started. |
| Grounding and delivery | A claim could be labeled as a greeting or limitation. A word limit could leave an affirmative opening without its condition. A failed stream could leave an unfinished reply visible. | The server owns identity, greeting and limitation wording. Clarifications require a question. Advice is checked against the speaker boundary and visitor brief. A whole answer that fails validation or exceeds the word limit is withheld. Interrupted text is cleared. |
| Evidence presentation | Unused records could trigger links, project navigation and stale memory. A shared URL hid all but one passage. | The browser merges distinct excerpts per link. Only cited evidence feeds source memory and controls. Supplementary passages appear separately. Exact neutral English evidence remains eligible for compact replies. First-person quotations receive attribution. |
| Corrections and quantities | The verifier could miss a delayed correction in mixed historical text. A proposal could contradict an evaluated calculation. Number parsing could change signs and scales. | Active labeled constraints receive separate contradiction checks. Numeric inputs have turn and occurrence IDs. Postfix calculations use selected operands. Proposals interpolate checked amounts through references. Invalid references, ambiguous numeric formats and arithmetic errors cannot silently substitute a computed value. |

The follow-up review caught joined placeholders, signs applied to computed results, multi-group integers, lost compact evidence and false positives on candidate mentions. Regression cases use new subjects and synthetic inputs. No question-specific project routing or additional generation stage was introduced.

## What passed

Tests ran on a clean checkout of the tagged commit in the existing worktree with Node 25.6.1, mock mode enabled and the provider key overridden with an empty value. The generated corpus had 173 chunks, ID `content:7a927fd6a5bb`, SHA-256 `168634d2278d16dd5e5cad1a71ee3fef813b87dcd8e1686ccf51d7d5d6d0ac3e`. The [asset manifest](../packages/interview-core/src/model-assets.ts) pins E5 and the optional multilingual classifier.

- API build passed. Application suites passed 22 core, 47 API and 57 frontend checks. Eleven booking tests passed with local fixtures.
- The verifier-disabled repeat passed 125 application checks and skipped the classifier-specific check. This repeat is separate from the primary total.
- The loopback mock preview passed 19 Playwright scenarios, public isolation checks at three widths, simulated private controls and interrupted stream recovery. Condorchito replay checks covered 14 runs and 186 frames. The temporary server was stopped.
- An injected SDK transport exercised the structured response and SSE paths. A delayed correction was also tested against the installed classifier. No paid inference, real calendar, production endpoint, booking or deployment was used.

## Remaining risks in priority order

1. **Semantic accuracy.** The generator still chooses the active constraints, numeric operands and operations. A valid expression can encode the wrong assumption or unit. Advice and classification checks are heuristic. An offline probe of the classifier missed an exclusion expressed as a transport preference. The verifier can also abstain on long inputs.
2. **Privacy coverage.** Explicit private state is isolated. Previously unseen availability wording in ordinary dialogue remains a risk. Additional boundary tests should include mixed languages and ambiguous personal disclosures.
3. **Perceived speed and naturalness.** The provider stream is assembled before the native API releases one checked answer event. This prevents a dropped qualification from changing a decision. It delays the first visible text. The more restrictive schema, formula notation, compact refusals and stock limitations may affect response quality. Live latency, token usage and cost are unknown.

Use a separately authorized, fresh evaluation before any release decision. Preserve the earlier archive and ledger. Do not reuse the previous request allowance.

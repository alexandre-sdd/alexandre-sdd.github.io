# Post-holdout fixes and verification

**Keep the deployment on hold.** The frozen interviews exposed two separate failure modes. Some questions reached a different answer policy from the one under development. Other questions or prior exchanges never reached that policy because a date triggered calendar screening. The follow-up fixes both boundaries and adds checks inside the new native answer path.

The original evaluation was frozen at `dbd84ed`. The [original results](semantic-results.md) still describe that version. The follow-up application changes are `28f0b54` and `717f332` on `feat/semantic-interviews`. There were no additional paid calls, no deployment and no modifications to the original archive. The ten conversations are now regression inputs. They cannot serve as another blind test.

## What changed

**The client identifies the service before sending a question.** A native server must advertise `semantic-v2` and automatic focus. The stream must carry the matching version, mode and requested role. A failed handshake keeps the draft and leaves local navigation available. The private legacy preview is a separate, explicitly labeled choice with approval for each potentially billable reply. A browser using the published endpoint will decline the older service until that service supports the native contract. The local browser targets loopback by default. Session history belongs to one endpoint and protocol.

**Visitor statements have their own lifetime.** A public question remains available when only its generated reply triggers the free-text privacy check. The request keeps the visitor’s words alone, drops the response and its metadata, and still sends a contiguous suffix of complete exchanges. The stored placeholder has no source or model state. Local, private, incomplete and interrupted exchanges remain excluded together. The API and browser use the same free-text guard. A date merely discussed in a longer business question has less influence on routing. A private pause alone cannot authorize an availability read. Public chat, private local review and lab simulation remain distinct.

**Evidence is selected before rendering each part.** The native model receives numbered sentences and returns typed parts within one structured response. A portfolio assertion references a sentence of a supplied record. The API resolves it locally, checks quantities and dates in that context, and shows the selected excerpt in the citation. An invalid reference causes an uncertainty response. If the generated wording fails a check, lacks strong support from the optional classifier or the classifier is unavailable, the server can quote the original sentence. The visitor can still see English source text in a French conversation. A response starts streaming after its first complete checked part. An interrupted stream remains ineligible for memory.

**The model also links restatements and recommendations to visible visitor turns.** The optional classifier can withhold a statement that strongly contradicts the selected brief. The API retains inferred labels on still-visible turns until superseded. The model still decides what type of statement it wrote and which turns are relevant. An incorrectly classified personal claim, a poor recommendation that adds new information, or a misunderstood decision criterion can escape these checks.

## Matched offline replay

Run `node scripts/evaluation/replay.mjs` from the built worktree with the private sibling archive present. The script verifies the frozen transcript digest, calls only local preparation and does not ask a model to answer. It counts every opportunity to include an earlier visitor statement once per request. There are 262 opportunities across the 76 original remote turns.

| Measurement | Frozen run | Replay after the fix |
| --- | ---: | ---: |
| Public questions sent or eligible | 76/78 | 78/78 |
| Earlier visitor statements available | 242/262 | 262/262 |
| Requests missing a prior visitor statement | 18/76 | 0/76 |
| Additional Railway requests | 76 in the original run | 0 |

The two previously local turns have no new replies. The replay evaluates their dispatch only. Two generated answers remained screened. The latest four complete exchanges were present in 30 of 36 applicable windows. In six windows the server received earlier visitor statements without the corresponding generated text. The new native message array measured 23,552.5 serialized characters at the median and 27,303 at p95. These are offline character counts. New output token counts, provider latency, billing and conversation scores are unavailable.

## Local verifier limits

The optional classifier is a pinned, quantized multilingual mDeBERTa NLI model. Its entailment score estimates whether a sentence supports a proposed statement. Its contradiction score can flag a reversal. At a 0.95 threshold, the integrated classifier accepted 43 of 48 supported and **5 of 48 unsupported** English and French hypotheses in two small synthetic development sets. These 96 pairs share 24 premises. They include difficult attribution and status distinctions. The classifier alone sometimes accepted a degree completion claim based on two semesters. This is a risk signal, never proof of truth.

The measured CPU process with E5 and the verifier loaded reached approximately 1,175 MiB RSS on an Apple M4 Pro. The verifier's first call took about 894 ms. Subsequent short pairs took 15.2 ms median and 18.0 ms p95. The test measured local classifier calls only. A single answer can need several. The default ONNX optimizations mattered for these quantized weights. A basic-optimization experiment produced no accepted paraphrases and was discarded. Set `INTERVIEW_VERIFIER=off` to avoid loading this model and use source text for portfolio claims. The verifier does not call an external service. The [execution guide](semantic-interviews.md) describes setup.

## Tests and remaining work

The clean application build passed 22 core, 32 API, 51 frontend and 11 booking tests. The Responses SDK test used an injected local transport and verified that an unsupported measurement never appeared in JSON or any streamed event. The browser suite passed 19 cases with mock transport. Additional checks covered the version mismatch before first send, private isolation, simulated legacy consent, three public layout widths and 14 Condorchito replays spanning 186 frames. No real calendar was used.

1. **High** — Validate the native structured response on real, authorized inference with new independent interviews. The prior service has no raw inference endpoint. The project had no direct provider credential. No substitute model was used for generation.
2. **High** — Measure factual support and decision quality on those conversations. Verify claims that mix personal contribution and team outcomes, correction handling and the accuracy of generated statement categories. The local classifier can miss errors.
3. **High** — Verify capacity and contract parity in an isolated environment before any rollout. The legacy compatibility bridge retains its old role default, retrieval and answer policy. The native client deliberately refuses to use it by accident.
4. **Medium** — Check how direct English quotations and buffered parts affect readability, time to first useful text and multilingual conversations. Continue adversarial privacy tests with invented data. Free-text recognition remains heuristic.

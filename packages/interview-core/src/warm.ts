import { loadGeneratedCorpus } from "./corpus.js";
import { similarities } from "./embeddings.js";
import { scoreSupport } from "./entailment.js";

/** Open the local models and the index before anyone asks. Failing here changes
 * nothing: each request still loads what it needs, with its own fallback. */
export async function warmUp() {
  await similarities(loadGeneratedCorpus(),["projects"]).catch(()=>undefined);
  await scoreSupport("I built a dashboard.","I built a dashboard.");
}

import { writeGeneratedCorpus } from "./corpus.js";
import { embedCorpus } from "./embeddings.js";
import { checkAssets } from "./model-assets.js";

const corpus = writeGeneratedCorpus();
console.log(`Generated ${corpus.chunkCount} interview corpus chunks.`);
if (process.env.INTERVIEW_EMBEDDINGS !== "off" && await checkAssets()) {
  await embedCorpus(corpus, true);
  console.log("Prepared local E5 index.");
} else {
  console.log("Lexical retrieval only. Run npm run setup:embeddings to enable multilingual E5.");
}

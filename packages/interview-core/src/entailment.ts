import { readFileSync } from "node:fs";
import { join } from "node:path";
import { verified, verifier } from "./model-assets.js";

export interface SupportScores {
  entailment: number;
  neutral: number;
  contradiction: number;
}
export type ScoreSupport = (premise: string, assertion: string) => Promise<SupportScores | undefined>;

async function load(): Promise<ScoreSupport | undefined> {
  const path = (name:string) => join(verifier.modelRoot, name);
  for (const [file, digest] of verifier.artifacts) {
    if (!await verified(path(file), digest)) return;
  }
  process.env.ORT_DISABLE_TELEMETRY = "1";
  const { Tokenizer } = await import("@huggingface/tokenizers");
  const ort = await import("onnxruntime-node");
  const json = (file:string) => JSON.parse(readFileSync(path(file), "utf8"));
  const tokenizer = new Tokenizer(json("tokenizer.json"), json("tokenizer_config.json"));
  const model = await ort.InferenceSession.create(path("onnx/model_int8.onnx"), {
    executionProviders:["cpu"], intraOpNumThreads:2, interOpNumThreads:1
  });
  return async (premise, assertion) => {
    const { ids } = tokenizer.encode(premise, { text_pair:assertion });
    // Do not truncate either side. A qualifier at the end can reverse a claim.
    if (ids.length > 512) return;
    const tensor = (v:number[]) => new ort.Tensor("int64", BigInt64Array.from(v, BigInt), [1,ids.length]);
    const output = await model.run({input_ids:tensor(ids), attention_mask:tensor(ids.map(()=>1))});
    const logits = output.logits.data;
    if (!(logits instanceof Float32Array) || logits.length !== 3 || !logits.every(Number.isFinite)) return;
    const max = Math.max(...logits);
    const weights = Array.from(logits, x => Math.exp(x-max));
    const total = weights.reduce((s,n) => s+n);
    // Label order belongs to the pinned model revision.
    const [entailment, neutral, contradiction] = weights.map(x => x/total);
    return { entailment, neutral, contradiction };
  };
}

let session: ReturnType<typeof load> | undefined;
export const scoreSupport: ScoreSupport = async (premise, assertion) => {
  if (process.env.INTERVIEW_VERIFIER === "off" || !premise.trim() || !assertion.trim()) return;
  try {
    session ??= load();
    return await (await session)?.(premise, assertion);
  } catch {
    // No implicit cloud fallback or second generation on model failure.
    return undefined;
  }
};

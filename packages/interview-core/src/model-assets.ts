import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

export const revision = "761b726dd34fb83930e26aab4e9ac3899aa1fa78";
export const modelRoot = fileURLToPath(new URL("../models/e5-small-q8/", import.meta.url));
export const artifacts = [
  ["onnx/model_quantized.onnx", "f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193"],
  ["tokenizer.json", "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39"],
  ["tokenizer_config.json", "a1d6bc8734a6f635dc158508bef000f8e2e5a759c7d92f984b2c86e5ff53425b"]
] as const;

export async function verified(path: string, digest: string) {
  if (!existsSync(path)) return false;
  const hash = createHash("sha256");
  for await (const bytes of createReadStream(path)) hash.update(bytes);
  return hash.digest("hex") === digest;
}

export async function checkAssets() {
  for (const [file, digest] of artifacts) {
    if (!await verified(join(modelRoot, file), digest)) return false;
  }
  return true;
}

// Classifier assets are installed separately. A smaller host can run the
// native API with extractive evidence and no second ONNX session.
export const verifier = {
  repository: "Xenova/mDeBERTa-v3-base-xnli-multilingual-nli-2mil7",
  revision: "0864ced79bf1ef851bfaf9dd9de0aa54d735d9d0",
  modelRoot: fileURLToPath(new URL("../models/xnli-int8/", import.meta.url)),
  artifacts: [
    ["onnx/model_int8.onnx", "0e00534691cac71d2a9a0319bce19df9d7c6f003acea00bef9967560584c1a77"],
    ["tokenizer.json", "e23095eb61ba944c7be3a5d3e8ec19e37ce7ced0daa03550bde03e83c21b3f8a"],
    ["tokenizer_config.json", "64c74bfe22b045501100885982d45e3280d33fd17e8ea576cdca4988e10a6ad9"]
  ]
} as const;

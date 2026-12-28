import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkAssets, modelRoot, revision } from "./model-assets.js";
import type { CorpusChunk, GeneratedCorpus } from "./types.js";

export function passage(chunk: CorpusChunk) {
  return `${chunk.title}. ${chunk.section}. ${chunk.text}`;
}

const dimensions = 384;
const cacheFile = fileURLToPath(new URL("../generated/e5-vectors.json", import.meta.url));

async function openEncoder() {
  if (!await checkAssets()) throw new Error("Missing or invalid local embedding assets");
  process.env.ORT_DISABLE_TELEMETRY = "1";
  const { Tokenizer } = await import("@huggingface/tokenizers");
  const ort = await import("onnxruntime-node");
  const json = (file: string) => JSON.parse(readFileSync(join(modelRoot, file), "utf8"));
  const tokenizer = new Tokenizer(json("tokenizer.json"), json("tokenizer_config.json"));
  const session = await ort.InferenceSession.create(join(modelRoot, "onnx/model_quantized.onnx"), {
    executionProviders: ["cpu"], intraOpNumThreads: 2
  });

  // One unpadded sequence at a time. E5 uses mean pooling and cosine similarity.
  return async (text: string) => {
    const { ids } = tokenizer.encode(text, { truncation: true, max_length: 512 });
    const tensor = (data: number[]) =>
      new ort.Tensor("int64", BigInt64Array.from(data, BigInt), [1, ids.length]);
    const result = await session.run({
      input_ids: tensor(ids),
      attention_mask: tensor(ids.map(() => 1)),
      token_type_ids: tensor(ids.map(() => 0))
    });
    const hidden = result.last_hidden_state.data;
    if (!(hidden instanceof Float32Array) || hidden.length !== ids.length * dimensions) {
      throw new Error("Unexpected embedding shape");
    }
    const vector = Array<number>(dimensions).fill(0);
    for (let i = 0; i < hidden.length; i++) vector[i % dimensions] += hidden[i];
    const norm = Math.hypot(...vector);
    if (!Number.isFinite(norm) || norm === 0) throw new Error("Invalid embedding");
    return vector.map(x => x / norm);
  };
}

let encoder: ReturnType<typeof openEncoder> | undefined;
const getEncoder = () => encoder ??= openEncoder();

function cachedVectors(documents: string[], key: string): number[][] | undefined {
  try {
    const cached = JSON.parse(readFileSync(cacheFile, "utf8"));
    if (cached.key === key && Array.isArray(cached.vectors) && cached.vectors.length === documents.length &&
        cached.vectors.every((v: unknown) => Array.isArray(v) && v.length === dimensions &&
          v.every(Number.isFinite) && Math.abs(Math.hypot(...v) - 1) < 1e-5)) return cached.vectors;
  } catch {
    // The local cache is optional and can always be rebuilt from the published corpus.
  }
}

// Only build-corpus persists vectors. User queries and chat history are never cached.
export async function embedCorpus(corpus: GeneratedCorpus, persist = false): Promise<number[][]> {
  const documents = corpus.chunks.map(chunk => "passage: " + passage(chunk));
  const key = createHash("sha256").update(JSON.stringify([revision, documents])).digest("hex");
  const cached = cachedVectors(documents, key);
  if (cached) return cached;
  const encode = await getEncoder();
  const vectors = [];
  for (const document of documents) vectors.push(await encode(document));
  if (persist) {
    mkdirSync(dirname(cacheFile), { recursive: true });
    const temp = `${cacheFile}.${process.pid}.tmp`;
    writeFileSync(temp, JSON.stringify({ key, vectors }));
    renameSync(temp, cacheFile);
  }
  return vectors;
}

const indexes = new WeakMap<GeneratedCorpus, Promise<number[][]>>();
export async function similarities(corpus: GeneratedCorpus, queries: string[]) {
  const encode = await getEncoder();
  let index = indexes.get(corpus);
  if (!index) {
    index = embedCorpus(corpus);
    indexes.set(corpus, index);
  }
  const vectors = await index;
  return Promise.all(queries.map(async query => {
    const q = await encode("query: " + query);
    return vectors.map(d => d.reduce((sum, value, i) => sum + value * q[i], 0));
  }));
}

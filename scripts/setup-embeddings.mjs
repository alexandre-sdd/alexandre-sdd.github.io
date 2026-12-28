// Explicit build step only. Pass --from DIR for an offline installation.
import { createWriteStream } from "node:fs";
import { copyFile, mkdir, rename, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { parseArgs } from "node:util";
import { artifacts, modelRoot, revision, verified } from "../packages/interview-core/src/model-assets.ts";

const { values } = parseArgs({ options: { from: { type: "string" } } });
for (const [file, digest] of artifacts) {
  const target = join(modelRoot, file);
  if (await verified(target, digest)) continue;
  await mkdir(dirname(target), { recursive: true });
  const tmp = target + "." + process.pid + ".partial";
  try {
    if (values.from) {
      const source = join(values.from, file);
      await copyFile(source, tmp).catch(async error => {
        if (error.code !== "ENOENT" || file === basename(file)) throw error;
        await copyFile(join(values.from, basename(file)), tmp);
      });
    } else {
      const url = `https://huggingface.co/Xenova/multilingual-e5-small/resolve/${revision}/${file}`;
      const response = await fetch(url, { signal: AbortSignal.timeout(240000) });
      if (!response.ok || !response.body) throw new Error(`Download failed for ${file} (HTTP ${response.status})`);
      await pipeline(response.body, createWriteStream(tmp));
    }
    if (!await verified(tmp, digest)) throw new Error(`SHA-256 mismatch for ${file}`);
    await rename(tmp, target);
  } finally {
    await rm(tmp, { force: true });
  }
}
console.log("Verified multilingual E5 small q8", revision);

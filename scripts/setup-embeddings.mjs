// Explicit build step only. Pass --from DIR for an offline installation.
import { createWriteStream } from "node:fs";
import { copyFile, mkdir, rename, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { parseArgs } from "node:util";
import { artifacts as e5Files, modelRoot as e5Root, revision as e5Revision, verified, verifier } from "../packages/interview-core/src/model-assets.ts";

const { values } = parseArgs({ options: { from: { type: "string" }, verifier: { type: "boolean" } } });
const { artifacts, modelRoot, revision, repository } = values.verifier ? verifier : {
  artifacts:e5Files, modelRoot:e5Root, revision:e5Revision, repository:"Xenova/multilingual-e5-small"
};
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
      const url = `https://huggingface.co/${repository}/resolve/${revision}/${file}`;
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
console.log("Verified", repository, revision);

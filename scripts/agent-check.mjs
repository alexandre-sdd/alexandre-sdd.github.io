// Run from the repository root. Keep raw output (potentially sensitive) out of Git.
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { once } from "node:events";

const [command, ...args] = process.argv.slice(2);
if (!command || !/^[\w:-]+$/.test(command)) throw new Error("Usage: node scripts/agent-check.mjs <npm-script>");
const git = (...argv) => execFileSync("git", argv, {encoding:"utf8"}).trimEnd();
const id = randomUUID();
const log = "docs/agent/events.jsonl";
mkdirSync("docs/agent", {recursive:true});
const status = () => git("status","--porcelain","--untracked-files=all").split("\n").filter(x=>x && !x.endsWith(log));
function record(event) {
  appendFileSync(log, JSON.stringify({v:1, id, at:new Date().toISOString(), scope:"automated-check", summary:command+" "+event.event, ...event})+"\n");
}
record({event:"started", command, branch:git("branch","--show-current"), head:git("rev-parse","HEAD"), changes:status()});
const start = Date.now();
const proc = spawn("npm", ["run",command,"--",...args], {stdio:["ignore","pipe","pipe"]});
const counts = [], failures = new Set();
for (const stream of [proc.stdout,proc.stderr]) {
  createInterface({input:stream}).on("line", line=>{
    console.log(line);
    const count = line.match(/^(?:ℹ|#) (pass|fail|skipped) (\d+)$/);
    if (count) counts.push([count[1], Number(count[2])]);
    const failure = line.match(/^(?:✖ |not ok \d+ - |FAIL )([^:(]{1,150})/);
    if (failure) failures.add(failure[1].trim());
  });
}
try {
  const [code,signal] = await once(proc,"close");
  record({event:"finished",code,signal,durationMs:Date.now()-start,counts,failures:[...failures],changes:status()});
  process.exitCode = code ?? 1;
} catch(e) {
  record({event:"failed",error:e.code ?? "runner_error"});
  process.exitCode = 1;
}

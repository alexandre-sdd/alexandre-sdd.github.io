import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { verifier } from "./model-assets.js";
import { scoreSupport } from "./entailment.js";

test("the optional classifier never sends text to a remote fallback", async t => {
  const prior=process.env.INTERVIEW_VERIFIER;
  t.after(()=>{
    if(prior===undefined)delete process.env.INTERVIEW_VERIFIER;
    else process.env.INTERVIEW_VERIFIER=prior;
  });
  process.env.INTERVIEW_VERIFIER="off";
  assert.equal(await scoreSupport("Local premise","Claim"),undefined);
  assert.equal(await scoreSupport("","Claim"),undefined);
});

test("installed multilingual classifier distinguishes a paraphrase from a reversal", async t => {
  if(process.env.INTERVIEW_VERIFIER==="off" ||
     !existsSync(join(verifier.modelRoot,verifier.artifacts[0][0]))) {
    t.skip("Optional verifier not installed or disabled");
    return;
  }
  const premise="The community team designed a garden.";
  for(const claim of ["A garden was designed by the community team.","Une équipe a conçu un jardin."]) {
    const support=await scoreSupport(premise,claim);
    assert.ok(support && support.entailment>0.95);
    assert.ok(Math.abs(support.entailment+support.contradiction+support.neutral-1)<1e-6);
  }
  const denied=await scoreSupport(premise,"The community team never designed a garden.");
  assert.ok(denied && denied.contradiction>0.95);
  assert.equal(await scoreSupport(premise.repeat(150),"A garden was designed."),undefined);
});

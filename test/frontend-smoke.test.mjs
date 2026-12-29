import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {nativeAnswerDetails} from "../interview/evidence.js";
import {evidenceFor} from "../interview/urls.js";

const read = (path) => fs.readFileSync(path, "utf8");

test("Work uses real evidence without repetitive result and learning scaffolding", () => {
  const html = read("work/index.html");
  assert.doesNotMatch(html, /id="work-memory"/);
  assert.doesNotMatch(html, /Learned:|Result:|placeholder\.svg|thumb\.svg/);
  assert.match(html, /Combination Outlier Detection/);
});

test("case studies render learning sections from content", () => {
  const caseScript = read("case-study.js");

  ["case-study-chanel.html", "case-study-forvia.html"].forEach((path) => {
    const html = read(path);
    assert.match(html, /id="case-learning-role"/);
    assert.match(html, /id="case-learning-decisions"/);
    assert.match(html, /id="case-learning-tradeoffs"/);
    assert.match(html, /id="case-learning-lessons"/);
  });

  assert.match(caseScript, /renderLearning/);
});

test("interview client dispatches locally before one unmodified stream request", () => {
  const script = read("interview/app.js");
  assert.match(script, /MAX_HISTORY_MESSAGES = 8/);
  const submit = script.slice(script.indexOf("async function submitQuestion("), script.indexOf("function bindEvents("));
  assert.ok(submit.indexOf("dispatchInterview(") >= 0);
  assert.ok(submit.indexOf("dispatchInterview(") < submit.indexOf("interviewContext("));
  assert.match(script, /interviewRequest\(question,memory,state.selectedRoleId,state.manualRole\)/);
  assert.doesNotMatch(script, /interview\/respond|modelQuestion\(|reviewClaims\(|portfolioIndex/);
  assert.match(script, /checks:payload.checks/);
  assert.match(script, /selectedRoleId:'auto'/);
  for(const path of ["index.html","interview/index.html"])assert.match(read(path), /Role focus: Automatic/);
});

test("AI-lexandre system page retains architecture and the current functional test set", () => {
  const html = read("ai-lexandre-system.html");

  assert.match(html, /System Architecture/);
  assert.match(html, /Functional Test Set/);
  assert.match(html, /mock mode/);
  assert.match(html, /V2 Regression Suite/);
  assert.equal(html.match(/class="test-status test-pass"/g)?.length, 19);
});

test("native answers cannot promote retrieved or stale projects to sources or suggestions", () => {
  const origin = "https://example.invalid";
  const record = {id:"record:1", title:"Example", projectId:"condorchito", publicUrl:"/work/#example"};
  const stale = {
    projectsUsed:[record], related:[record], retrieval:{results:[record]}, offerReplay:true,
    followUps:["What about this project?"], memoryState:{recentSources:[record],labels:[{turn:1,kind:"opening"}]}
  };
  for (const fields of [
    {grounding:"direct",citations:[]}, {grounding:"partial"}, {grounding:"withheld",citations:[record]},
    {origin:"fallback",citations:[record]}, {origin:"connection",citations:[record]},
    {citations:[null,{publicUrl:"javascript:void(0)"}]}
  ]) {
    const details = nativeAnswerDetails({...stale,...fields}, origin);
    assert.deepEqual(evidenceFor(details, origin), []);
    assert.deepEqual(details.related, []);
    assert.deepEqual(details.followUps, []);
    assert.equal(details.offerReplay, false);
    assert.deepEqual(details.memoryState.recentSources, []);
    assert.deepEqual(details.memoryState.labels, stale.memoryState.labels);
  }
});

test("partial native answers retain only cited sources and replay, including after restore", () => {
  const origin = "https://example.invalid";
  const cited = {id:"demo:1", title:"Recording", projectId:"condorchito", publicUrl:"/work/#demo"};
  const other = {id:"demo:2", title:"Other", publicUrl:"/work/#other"};
  const answer = {
    grounding:"partial",citations:[cited],projectsUsed:[other],related:[other,cited],
    memoryState:{recentSources:[other,cited]},followUps:["Can I see it?"]
  };
  const partial = nativeAnswerDetails(answer, origin);
  assert.deepEqual(nativeAnswerDetails(partial, origin), partial);
  assert.deepEqual(evidenceFor(partial, origin).map(item => item.url), [cited.publicUrl]);
  assert.deepEqual(partial.memoryState.recentSources, [cited]);
  assert.equal(partial.offerReplay, true);
  assert.deepEqual(partial.followUps, []);
  assert.deepEqual(partial.related, []);
  const complete = nativeAnswerDetails({...answer,grounding:"direct"}, origin);
  assert.deepEqual(complete.followUps, answer.followUps);
  assert.deepEqual(complete.related, [cited]);
});

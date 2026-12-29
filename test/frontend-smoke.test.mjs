import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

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
  assert.ok(submit.indexOf("dispatchInterview(") < submit.indexOf("v2Request("));
  assert.match(script, /v2Request\(question,state.messages,state.selectedRoleId,MAX_HISTORY_MESSAGES\)/);
  assert.doesNotMatch(script, /interview\/respond|modelQuestion\(|reviewClaims\(|portfolioIndex/);
  assert.match(script, /checks:payload.checks/);
  assert.match(script, /selectedRoleId:'ai-engineer'/);
  for(const path of ["index.html","interview/index.html"])assert.match(read(path), /Role focus: AI Engineer/);
});

test("AI-lexandre system page retains architecture and the current functional test set", () => {
  const html = read("ai-lexandre-system.html");

  assert.match(html, /System Architecture/);
  assert.match(html, /Functional Test Set/);
  assert.match(html, /mock mode/);
  assert.match(html, /V2 Regression Suite/);
  assert.equal(html.match(/class="test-status test-pass"/g)?.length, 19);
});

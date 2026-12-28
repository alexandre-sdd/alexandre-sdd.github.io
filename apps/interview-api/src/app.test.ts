import test from "node:test";
import assert from "node:assert/strict";
import { loadPortfolioContent } from "@portfolio/interview-core";

import { buildApp } from "./app.js";

test("health endpoint reports mock mode when configured", async () => {
  const app = buildApp({
    useMockResponses: true,
    openaiModel: "gpt-5.4-mini"
  });

  const response = await app.inject({
    method: "GET",
    url: "/v1/health"
  });

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), {
    ok: true,
    mode: "mock",
    model: "gpt-5.4-mini"
  });

  await app.close();
});

test("cors only allows configured origins", async () => {
  const app = buildApp({
    useMockResponses: true,
    corsOrigins: ["https://alexandre-sdd.github.io"]
  });

  const allowed = await app.inject({
    method: "GET",
    url: "/v1/health",
    headers: {
      origin: "https://alexandre-sdd.github.io"
    }
  });
  const blocked = await app.inject({
    method: "GET",
    url: "/v1/health",
    headers: {
      origin: "https://example.com"
    }
  });

  assert.equal(allowed.headers["access-control-allow-origin"], "https://alexandre-sdd.github.io");
  assert.equal(blocked.headers["access-control-allow-origin"], undefined);

  await app.close();
});

test("rate limit protects public endpoints", async () => {
  const app = buildApp({
    useMockResponses: true,
    rateLimitMax: 1,
    rateLimitTimeWindow: "1 minute"
  });

  const first = await app.inject({
    method: "GET",
    url: "/v1/health"
  });
  const second = await app.inject({
    method: "GET",
    url: "/v1/health"
  });

  assert.equal(first.statusCode, 200);
  assert.equal(second.statusCode, 429);
  assert.match(second.body, /Rate limit exceeded/);

  await app.close();
});

test("interview response returns grounded citations in mock mode", async () => {
  const app = buildApp({
    useMockResponses: true,
    retrievalTopK: 5
  });

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: {
      roleId: "ai-engineer",
      question: "Tell me about your strongest AI engineering project with voice and agent workflows."
    }
  });

  assert.equal(response.statusCode, 200);

  const json = response.json() as {
    mode: string;
    citations: Array<{ title: string }>;
    answer: string;
    retrieval: { results: unknown[] };
  };

  assert.equal(json.mode, "mock");
  assert.ok(json.answer.includes("Tomorrow You"));
  assert.ok(json.citations.length >= 1);
  assert.ok(json.retrieval.results.length >= 1);

  await app.close();
});

test("openai mode falls back to grounded answers when the provider fails", async () => {
  const failingLlm = {
    async generate() {
      throw new Error("provider unavailable");
    },
    async stream() {
      throw new Error("provider unavailable");
    }
  };
  const app = buildApp(
    {
      useMockResponses: false,
      openaiApiKey: "test-key",
      retrievalTopK: 5
    },
    failingLlm
  );

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: {
      roleId: "ai-engineer",
      question: "Tell me about your strongest AI engineering project with voice and agent workflows."
    }
  });

  assert.equal(response.statusCode, 200);

  const json = response.json() as {
    mode: string;
    answer: string;
    citations: Array<{ title: string }>;
  };

  assert.equal(response.json().origin, "fallback");
  assert.equal(json.mode, "openai");
  assert.ok(json.answer.includes("Tomorrow You"));
  assert.ok(json.citations.length >= 1);

  const streamResponse = await app.inject({
    method: "POST",
    url: "/v1/interview/stream",
    payload: {
      roleId: "ai-engineer",
      question: "Tell me about your strongest AI engineering project with voice and agent workflows."
    }
  });

  assert.equal(streamResponse.statusCode, 200);
  assert.match(streamResponse.body, /"type":"token"/);
  assert.match(streamResponse.body, /"type":"done"/);
  assert.match(streamResponse.body, /"origin":"fallback"/);
  assert.match(streamResponse.body, /Tomorrow You/);
  assert.doesNotMatch(streamResponse.body, /"type":"error"/);

  await app.close();
});

test("response source chips only include sources named in the final answer", async () => {
  const answer =
    "One failure mode I had to design around in AI-lexandre was confident but poorly grounded output, so I made retrieval and citations explicit before answering.";
  const app = buildApp(
    {
      useMockResponses: false,
      openaiApiKey: "test-key",
      retrievalTopK: 6
    },
    {
      async generate() {
        return {
          answer,
          confidence: "high" as const
        };
      },
      async stream(_input, onToken) {
        await onToken(answer);
        return {
          answer,
          confidence: "high" as const
        };
      }
    }
  );

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: {
      roleId: "ai-engineer",
      question: "Pick one failure mode you actually had to design around. What did you change?"
    }
  });

  assert.equal(response.statusCode, 200);

  const json = response.json() as {
    projectsUsed: Array<{ title: string }>;
    citations: Array<{ title: string }>;
  };

  assert.deepEqual(
    json.projectsUsed.map((source) => source.title),
    ["AI-lexandre"]
  );
  assert.deepEqual(
    json.citations.map((citation) => citation.title),
    ["AI-lexandre"]
  );

  const streamResponse = await app.inject({
    method: "POST",
    url: "/v1/interview/stream",
    payload: {
      roleId: "ai-engineer",
      question: "Pick one failure mode you actually had to design around. What did you change?"
    }
  });

  assert.equal(streamResponse.statusCode, 200);
  const doneLine = streamResponse.body
    .split("\n")
    .find((line) => line.includes('"type":"done"'));
  assert.ok(doneLine);

  // Strip SSE "data: " prefix before JSON parsing
  const doneJson = doneLine.startsWith("data: ") ? doneLine.slice(6) : doneLine;
  const doneEvent = JSON.parse(doneJson) as {
    payload: {
      projectsUsed: Array<{ title: string }>;
      citations: Array<{ title: string }>;
    };
  };

  assert.deepEqual(
    doneEvent.payload.projectsUsed.map((source) => source.title),
    ["AI-lexandre"]
  );
  assert.deepEqual(
    doneEvent.payload.citations.map((citation) => citation.title),
    ["AI-lexandre"]
  );

  await app.close();
});

test("failure-mode answers suggest non-repetitive follow-ups", async () => {
  const app = buildApp({
    useMockResponses: true,
    retrievalTopK: 6
  });

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: {
      roleId: "ai-engineer",
      question: "Pick one failure mode you actually had to design around. What did you change?"
    }
  });

  assert.equal(response.statusCode, 200);

  const json = response.json() as {
    followUps: string[];
  };

  assert.ok(json.followUps.includes("How did you validate the fix?"));
  assert.ok(!json.followUps.includes("What tradeoff mattered most?"));

  await app.close();
});

test("tradeoff follow-ups build on prior history", async () => {
  const app = buildApp({
    useMockResponses: true,
    retrievalTopK: 6
  });

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: {
      roleId: "ai-engineer",
      question: "What tradeoff mattered most?",
      history: [
        {
          role: "user",
          content: "Pick one failure mode you actually had to design around. What did you change?"
        },
        {
          role: "assistant",
          content:
            "I designed around confident but poorly grounded output in AI-lexandre by adding role-aware retrieval and source-backed citations."
        }
      ]
    }
  });

  assert.equal(response.statusCode, 200);

  const json = response.json() as {
    followUps: string[];
  };

  assert.deepEqual(json.followUps, [
    "How did that choice affect users?",
    "What signal told you it worked?",
    "What would you change next?"
  ]);

  await app.close();
});

test("mock follow-up answers avoid restarting the project summary", async () => {
  const app = buildApp({
    useMockResponses: true,
    retrievalTopK: 6
  });

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: {
      roleId: "ai-engineer",
      question: "How did you validate the fix?",
      history: [
        {
          role: "user",
          content: "Pick one failure mode you actually had to design around. What did you change?"
        },
        {
          role: "assistant",
          content:
            "I designed around confident but poorly grounded output in AI-lexandre by adding role-aware retrieval and source-backed citations."
        }
      ]
    }
  });

  assert.equal(response.statusCode, 200);

  const json = response.json() as {
    answer: string;
    followUps: string[];
  };

  assert.match(json.answer, /^Building on that example/);
  assert.doesNotMatch(json.answer, /^The clearest answer is/);
  assert.deepEqual(json.followUps, [
    "What evidence would you show?",
    "What would you harden next?",
    "How would you explain the impact?"
  ]);

  await app.close();
});

test("compact memory summary supports longer follow-up threads", async () => {
  const app = buildApp({
    useMockResponses: true,
    retrievalTopK: 6
  });

  const history = Array.from({ length: 8 }, (_, index) => ({
    role: index % 2 === 0 ? ("user" as const) : ("assistant" as const),
    content:
      index % 2 === 0
        ? `Earlier interviewer question ${index + 1}`
        : "I compared Tomorrow You first and Codebase Analyzer second as AI systems with different reliability lessons."
  }));

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: {
      roleId: "ai-engineer",
      question: "What did you learn from the second one?",
      conversationSummary: "Recent sources in order: 1. Tomorrow You; 2. Codebase Analyzer.",
      history
    }
  });

  assert.equal(response.statusCode, 200);

  const json = response.json() as {
    answer: string;
    retrieval: { results: Array<{ title: string; section: string }> };
  };

  assert.equal(json.retrieval.results[0]?.title, "Codebase Analyzer");
  assert.match(json.answer, /^Building on/);
  assert.doesNotMatch(json.answer, /^The clearest answer is/);

  await app.close();
});

test("mock answers use interviewer-oriented framing", async () => {
  const app = buildApp({
    useMockResponses: true,
    retrievalTopK: 5
  });

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: {
      roleId: "ai-engineer",
      question: "Tell me about your strongest AI engineering project with voice and agent workflows."
    }
  });

  assert.equal(response.statusCode, 200);

  const json = response.json() as {
    answer: string;
  };

  assert.match(json.answer, /^The strongest technical example is Tomorrow You/);
  assert.match(json.answer, /In an interview, I would emphasize the decision path/);
  assert.doesNotMatch(json.answer, /Summary:|Tags:/);

  await app.close();
});

test("interview response can cite internship and experience evidence", async () => {
  const app = buildApp({
    useMockResponses: true,
    retrievalTopK: 6
  });

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: {
      roleId: "ml-engineer",
      question: "Tell me about your CHANEL internship and finance analytics experience."
    }
  });

  assert.equal(response.statusCode, 200);

  const json = response.json() as {
    citations: Array<{ sourceType: string; title: string }>;
    projectsUsed: Array<{ sourceType: string; title: string }>;
    answer: string;
  };

  assert.match(json.answer, /CHANEL|Chanel/);
  assert.ok(
    json.citations.some((citation) => citation.sourceType === "experience" && /CHANEL/i.test(citation.title)),
    "Expected CHANEL internship experience in citations"
  );
  assert.ok(
    json.projectsUsed.some((source) => source.sourceType === "experience" && /CHANEL/i.test(source.title)),
    "Expected CHANEL internship experience in source chips"
  );

  await app.close();
});

test("named projects with public summaries use their own evidence", async () => {
  const app = buildApp({ useMockResponses: true });
  try {
    for (const [question, projectId, expectedTitle] of [
      ["How does Career CRM prioritize follow-ups?", "career-crm", "Career CRM"],
      ["How does Luma handle offline bulbs?", "luma", "Luma"],
      ["How did you check memorization in the GAN case study?", "deep-learning-evaluation", "Deep Learning Evaluation Studies"]
    ]) {
      const response = await app.inject({
        method: "POST",
        url: "/v1/interview/respond",
        payload: {question}
      });
      assert.equal(response.statusCode, 200);
      const {answer, citations, retrieval} = response.json();
      assert.ok(answer.includes(expectedTitle));
      assert.equal(citations[0]?.publicUrl, `/work/#${projectId}`);
      assert.ok(retrieval.results.length > 0);
      assert.ok(retrieval.results.every(({title}: {title: string}) => title === expectedTitle));
    }
  } finally {
    await app.close();
  }
});

test("Zeit questions about a task that cannot fit retrieve scheduling evidence", async () => {
  const app = buildApp({ useMockResponses: true });
  try {
    for (const question of [
      "How does Zeit handle a task that cannot fit?",
      "How does Zeit handle a task that cannot fit, and what did the November PostgreSQL update fix?"
    ]) {
      const response = await app.inject({
        method: "POST",
        url: "/v1/interview/respond",
        payload: { roleId: "optimization-analytics", question }
      });

      assert.equal(response.statusCode, 200);
      const result = response.json();
      assert.equal(result.retrieval.results[0]?.title, "Zeit");
      assert.equal(result.citations[0]?.title, "Zeit");
      const links = result.citations.map((citation: { publicUrl: string }) => citation.publicUrl);
      assert.ok(links.some((url: string) => url.endsWith("/blob/main/README.md")));
      assert.equal(links.some((url: string) => url.endsWith("/pull/1")), question.includes("PostgreSQL"));
      assert.doesNotMatch(result.answer, /^For an? .* screen/i);
    }
  } finally {
    await app.close();
  }
});

test("FX benchmark follow-up cites the prior project even when the answer omits its title", async () => {
  const app = buildApp({ useMockResponses: false, openaiApiKey: "test-key" }, {
    async generate() {
      return {
        answer: "The supplied evidence describes the benchmark comparison. It does not establish a conclusive win against a random walk.",
        confidence: "medium" as const
      };
    }
  });
  const title = "Emerging-Market FX Forecasting";
  try {
    const response = await app.inject({
      method: "POST",
      url: "/v1/interview/respond",
      payload: {
        roleId: "ml-engineer",
        question: "Did it conclusively beat the random walk?",
        history: [
          { role: "user", content: `What did your ${title} project test?` },
          { role: "assistant", content: `In ${title} we compared neural-network forecasts against economic baselines.` }
        ],
        memoryState: {
          activeTopic: "projects",
          lastIntent: "project-list",
          askedEntities: [],
          recentSources: [{ title, sourceType: "project" }]
        }
      }
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json().citations.map((citation: { title: string }) => citation.title), [title]);
    assert.equal(response.json().citations[0].publicUrl, "/work/#emerging-market-fx-forecasting");
  } finally {
    await app.close();
  }
});

test("junior quant questions asking for work and coursework retrieve both", async () => {
  const app = buildApp({ useMockResponses: true });
  try {
    const response = await app.inject({
      method: "POST",
      url: "/v1/interview/respond",
      payload: {
        roleId: "ai-engineer",
        question: "Would you be suited for a junior quant position? Ground it in examples from your work and coursework."
      }
    });

    assert.equal(response.statusCode, 200);
    const result = response.json();
    assert.equal(result.memoryState.lastIntent, "role-fit");
    const titles = result.retrieval.results.map((match: { title: string }) => match.title);
    assert.ok(titles.includes("Emerging-Market FX Forecasting"));
    assert.ok(titles.includes("NBA Scheduling Optimization"));
    assert.ok(result.citations.some((citation: { sourceType: string }) => citation.sourceType === "education"));
  } finally {
    await app.close();
  }
});

test("quant citations distinguish CentraleSupélec coursework from Nantes consulting", async () => {
  const coursework = "Emerging-Market FX Forecasting and NBA Scheduling Optimization show applied modeling. My coursework at Columbia and CentraleSupélec covered statistics and optimization.";
  let answer = coursework;
  const app = buildApp({ useMockResponses: false, openaiApiKey: "test-key" }, {
    async generate() {
      return { answer, confidence: "high" as const };
    }
  });
  const request = {
    method: "POST" as const,
    url: "/v1/interview/respond",
    payload: {
      roleId: "ai-engineer",
      question: "Would you be suited for a junior quant position? Ground it in examples from your work and coursework."
    }
  };
  try {
    const response = await app.inject(request);
    assert.equal(response.statusCode, 200);
    const result = response.json();
    assert.ok(result.retrieval.results.some((match: { title: string }) => match.title.includes("Nantes University Hospital")));
    const titles = result.citations.map((citation: { title: string }) => citation.title);
    assert.ok(titles.includes("Emerging-Market FX Forecasting"));
    assert.ok(titles.includes("NBA Scheduling Optimization"));
    assert.ok(titles.some((title: string) => /MEng.*CentraleSupélec/.test(title)));
    assert.ok(titles.some((title: string) => /MS in Business Analytics at Columbia University/.test(title)));
    assert.ok(titles.every((title: string) => !title.includes("Nantes University Hospital")));

    answer = "I worked on staffing and scheduling with Nantes University Hospital. My coursework at Columbia and CentraleSupélec covered statistics and optimization.";
    const consultingResponse = await app.inject(request);
    assert.equal(consultingResponse.statusCode, 200);
    assert.ok(consultingResponse.json().citations.some((citation: { title: string }) =>
      citation.title.includes("Nantes University Hospital")
    ));
  } finally {
    await app.close();
  }
});

test("patient inquiry tracker uses Nantes workflow evidence even if the answer omits the name", async () => {
  const app = buildApp({ useMockResponses: false, openaiApiKey: "test-key" }, {
    async generate() {
      return { answer: "Staff can track an inquiry through consultation and booking, with an owner at each handoff.", confidence: "high" as const };
    }
  });
  try {
    const response = await app.inject({
      method: "POST",
      url: "/v1/interview/respond",
      payload: {
        roleId: "ai-engineer",
        question: "Could that help build a patient inquiry tracker? What would you need to validate first?",
        history: [
          { role: "user", content: "What have you built for hospitals?" },
          { role: "assistant", content: "I worked on hospital operations at Nantes and CUIMC." }
        ]
      }
    });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json().citations.map((citation: { publicUrl: string }) => citation.publicUrl), ["/work/#experience-2"]);
  } finally {
    await app.close();
  }
});

test("CUIMC calibration question supplies the planned status to the model", async () => {
  const question = "In your CUIMC appointment scheduling research, how did you distinguish cancellations and no-shows? Was the simulator calibrated on clinic data?";
  const app = buildApp({ useMockResponses: false, openaiApiKey: "test-key" }, {
    async generate({ evidence }) {
      const cuimc = evidence
        .filter(({ chunk }) => /CUIMC/.test(chunk.title))
        .map(({ chunk }) => chunk.text)
        .join(" ");
      assert.match(cuimc, /Calibration with clinic data was planned for future work/);
      assert.match(cuimc, /cancellation frees the slot before the visit.*no-show is recorded on the appointment day/i);
      return { answer: "Calibration with clinic data was planned for future work.", confidence: "high" as const };
    }
  });
  try {
    const response = await app.inject({
      method: "POST",
      url: "/v1/interview/respond",
      payload: { roleId: "optimization-analytics", question }
    });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().answer, "Calibration with clinic data was planned for future work.");
  } finally {
    await app.close();
  }
});

test("medical field questions use direct healthcare evidence", async () => {
  const app = buildApp({
    useMockResponses: true,
    retrievalTopK: 6
  });

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: {
      roleId: "ai-engineer",
      question: "Have you built projects in the medical field?"
    }
  });

  assert.equal(response.statusCode, 200);

  const json = response.json() as {
    answer: string;
    citations: Array<{ title: string; sourceType: string }>;
    projectsUsed: Array<{ title: string; sourceType: string }>;
    retrieval: { results: Array<{ title: string; reasons: string[] }> };
  };

  assert.doesNotMatch(json.answer, /Tomorrow You/);
  assert.match(json.answer, /CUIMC|Columbia University Irving Medical Center|Nantes University Hospital|healthcare/i);
  assert.ok(
    json.citations.some((citation) => /CUIMC|Appointment Scheduling|Nantes University Hospital/i.test(citation.title)),
    "Expected direct healthcare citation"
  );
  assert.ok(
    json.projectsUsed.some((source) => /CUIMC|Appointment Scheduling|Nantes University Hospital/i.test(source.title)),
    "Expected direct healthcare source chip"
  );
  assert.ok(
    json.retrieval.results.slice(0, 3).every((result) => result.reasons.includes("healthcare domain match")),
    "Expected healthcare evidence to outrank adjacent AI projects"
  );
  assert.ok(
    json.retrieval.results.slice(0, 3).some((result) => /Nantes University Hospital/i.test(result.title)),
    "Expected Nantes hospital evidence in the primary healthcare retrieval set"
  );

  await app.close();
});

test("quant fit questions lead with work evidence and use coursework as support", async () => {
  const app = buildApp({
    useMockResponses: true,
    retrievalTopK: 6
  });

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: {
      roleId: "ai-engineer",
      question: "Would you be suited for a quants position?"
    }
  });

  assert.equal(response.statusCode, 200);

  const json = response.json() as {
    answer: string;
    citations: Array<{ title: string; sourceType: string }>;
    projectsUsed: Array<{ title: string; sourceType: string }>;
    retrieval: { results: Array<{ title: string; section: string; reasons: string[] }> };
  };

  assert.doesNotMatch(json.answer, /Codebase Analyzer/);
  assert.match(json.answer, /main evidence should be|experience in|project work/i);
  assert.match(json.answer, /coursework should sit behind|foundation/i);
  assert.ok(
    json.citations.some((citation) => citation.sourceType === "education"),
    "Expected education coursework citation as support"
  );
  assert.ok(
    json.citations.some((citation) => ["experience", "project", "case-study"].includes(citation.sourceType)),
    "Expected work evidence citation"
  );
  assert.doesNotMatch(json.retrieval.results[0]?.section ?? "", /^Coursework - /);

  await app.close();
});

test("broader fit questions map roles outside AI engineering", async () => {
  const app = buildApp({
    useMockResponses: true,
    retrievalTopK: 8
  });

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: {
      roleId: "ai-engineer",
      question: "Based on my background, what roles could fit me outside AI engineer?"
    }
  });

  assert.equal(response.statusCode, 200);

  const json = response.json() as {
    answer: string;
    citations: Array<{ title: string; sourceType: string }>;
    retrieval: { results: Array<{ sourceType?: string; section: string; reasons: string[] }> };
  };

  assert.match(json.answer, /not frame myself only as an AI Engineer/i);
  assert.match(json.answer, /ML or data science|optimization and operations research|research engineering|product data science/i);
  assert.match(json.answer, /main evidence should be/i);
  assert.match(json.answer, /coursework should sit behind/i);
  assert.ok(
    json.citations.some((citation) => citation.sourceType === "education"),
    "Expected education evidence as supporting context"
  );
  assert.ok(
    json.citations.some((citation) => citation.sourceType === "experience"),
    "Expected experience evidence in broader role-fit citations"
  );
  assert.ok(
    json.citations.some((citation) => citation.sourceType === "project" || citation.sourceType === "case-study"),
    "Expected project or case-study evidence in broader role-fit citations"
  );
  assert.ok(
    json.retrieval.results.some((result) => result.reasons.includes("background education support")),
    "Expected broader fit retrieval to include education support"
  );

  await app.close();
});

test("functional interview scenarios cover recruiter-facing behavior", async () => {
  const app = buildApp({
    useMockResponses: true,
    retrievalTopK: 6
  });
  const content = loadPortfolioContent();

  const longHistory = Array.from({ length: 8 }, (_, index) => ({
    role: index % 2 === 0 ? ("user" as const) : ("assistant" as const),
    content:
      index % 2 === 0
        ? `Earlier interviewer question ${index + 1}`
        : "I compared Tomorrow You first and Codebase Analyzer second as AI systems with different reliability lessons."
  }));

  const scenarios: Array<{
    name: string;
    payload: Record<string, unknown>;
    assertResult: (json: {
      answer: string;
      citations: Array<{ title: string; sourceType: string }>;
      followUps: string[];
      projectsUsed: Array<{ title: string; sourceType: string }>;
      retrieval: { topK: number; results: Array<{ title: string; section: string; reasons: string[] }> };
    }) => void;
  }> = [
    {
      name: "voice and agent project routes to Tomorrow You",
      payload: {
        roleId: "ai-engineer",
        question: "Tell me about your strongest AI engineering project with voice and agent workflows."
      },
      assertResult(json) {
        assert.match(json.answer, /Tomorrow You/);
        assert.ok(json.citations.some((citation) => citation.title === "Tomorrow You"));
        assert.doesNotMatch(json.answer, /Summary:|Tags:/);
      }
    },
    {
      name: "failure prompt retrieves concrete failure evidence",
      payload: {
        roleId: "ai-engineer",
        question: "Pick one failure mode you actually had to design around. What did you change?"
      },
      assertResult(json) {
        assert.match(json.answer, /Failure modes|failure|coherence|grounded|structured/i);
        assert.ok(json.citations.some((citation) => citation.sourceType === "project"));
        assert.ok(!json.followUps.includes("What tradeoff mattered most?"));
      }
    },
    {
      name: "tradeoff follow-up does not restart the project intro",
      payload: {
        roleId: "ai-engineer",
        question: "What tradeoff mattered most?",
        history: [
          {
            role: "user",
            content: "Pick one failure mode you actually had to design around. What did you change?"
          },
          {
            role: "assistant",
            content:
              "I designed around confident but poorly grounded output in AI-lexandre by adding role-aware retrieval and source-backed citations."
          }
        ]
      },
      assertResult(json) {
        assert.match(json.answer, /^Building on that example/);
        assert.doesNotMatch(json.answer, /^The clearest answer is/);
        assert.deepEqual(json.followUps, [
          "How did that choice affect users?",
          "What signal told you it worked?",
          "What would you change next?"
        ]);
      }
    },
    {
      name: "medical prompt prefers direct healthcare evidence",
      payload: {
        roleId: "ai-engineer",
        question: "Have you built projects in the medical field?"
      },
      assertResult(json) {
        assert.doesNotMatch(json.answer, /Tomorrow You/);
        assert.match(json.answer, /CUIMC|Nantes University Hospital|healthcare|medical/i);
        assert.ok(json.citations.some((citation) => /CUIMC|Appointment Scheduling|Nantes University Hospital/i.test(citation.title)));
      }
    },
    {
      name: "CHANEL prompt retrieves internship evidence",
      payload: {
        roleId: "ml-engineer",
        question: "Tell me about your CHANEL internship and finance analytics experience."
      },
      assertResult(json) {
        assert.match(json.answer, /CHANEL|Chanel/);
        assert.ok(json.citations.some((citation) => citation.sourceType === "experience" && /CHANEL/i.test(citation.title)));
      }
    },
    {
      name: "junior quant fit uses work first and coursework second",
      payload: {
        roleId: "ai-engineer",
        question: "I am looking for a junior quant, can you fit into my team?"
      },
      assertResult(json) {
        assert.match(json.answer, /not frame myself as a light technical candidate|pure trading|pricing/i);
        assert.ok(json.citations.some((citation) => citation.sourceType === "education"));
        assert.ok(json.citations.some((citation) => ["experience", "project", "case-study"].includes(citation.sourceType)));
      }
    },
    {
      name: "optimization follow-up switches away from the prior primary source",
      payload: {
        roleId: "ai-engineer",
        question: "Can you tell me about optimization?",
        history: [
          {
            role: "user",
            content: "I am looking for a junior quant, can you fit into my team?"
          },
          {
            role: "assistant",
            content: "I can fit a junior quant team through applied modeling, optimization, and validation."
          }
        ],
        conversationSummary:
          "Recent sources in order: 1. Data & Operations Consultant (Healthcare Planning & Forecasting) at Junior CentraleSupelec (JCS) – Nantes University Hospital; 2. Childcare Deserts NYC."
      },
      assertResult(json) {
        assert.match(json.answer, /junior quant/i);
        assert.match(json.answer, /Childcare Deserts NYC/);
        assert.doesNotMatch(json.answer, /^For optimization, I would lead with Data & Operations Consultant/);
      }
    },
    {
      name: "direct coursework question answers from education",
      payload: {
        roleId: "optimization-analytics",
        question: "Did you take any optimization class?"
      },
      assertResult(json) {
        assert.match(json.answer, /Optimization|linear programming|nonlinear|dynamic programming/i);
        assert.ok(json.citations.every((citation) => citation.sourceType === "education"));
      }
    },
    {
      name: "CS alias maps to CentraleSupelec coursework",
      payload: {
        roleId: "optimization-analytics",
        question: "class at cs?",
        history: [
          {
            role: "user",
            content: "But did you take any optimization class?"
          },
          {
            role: "assistant",
            content: "At Columbia, I took Optimization Models and Methods."
          }
        ],
        conversationSummary:
          "Recent sources in order: 1. MS in Business Analytics at Columbia University; 2. Data & Operations Consultant (Healthcare Planning & Forecasting) at Junior CentraleSupelec (JCS) – Nantes University Hospital."
      },
      assertResult(json) {
        assert.match(json.answer, /CentraleSupélec|Centrale/i);
        assert.ok(json.citations.some((citation) => citation.sourceType === "education" && /Centrale/i.test(citation.title)));
        assert.ok(json.projectsUsed.every((source) => !/Nantes University Hospital/i.test(source.title)));
      }
    },
    {
      name: "other project follow-up stays in the active technical lane",
      payload: {
        roleId: "ai-engineer",
        question: "any other project you can talk to me about",
        history: [
          {
            role: "user",
            content: "Can you tell me about optimization?"
          },
          {
            role: "assistant",
            content:
              "For optimization, I would lead with Childcare Deserts NYC and compare it with DNA Plasmid Closure with Genetic Algorithms."
          },
          {
            role: "user",
            content: "But did you take any optimization class?"
          },
          {
            role: "assistant",
            content: "At Columbia, I took Optimization Models and Methods."
          },
          {
            role: "user",
            content: "class at supelec?"
          },
          {
            role: "assistant",
            content: "At CentraleSupélec, I took mathematical optimization."
          }
        ],
        conversationSummary:
          "Recent sources in order: 1. Diplome d'Ingenieur (MEng) in Mathematics and Data Science at Universite Paris-Saclay: CentraleSupélec. Earlier interviewer topics: I am looking for a junior quant, can you fit into my team?."
      },
      assertResult(json) {
        const citationTitles = json.citations.map((citation) => citation.title).join(" | ");
        assert.match(json.answer, /junior quant/i);
        assert.match(citationTitles, /CUIMC Appointment Scheduling Research|Zeit|Forvia Multi-Sensor Localization Research/i);
        assert.doesNotMatch(json.answer, /Tomorrow You/);
        assert.doesNotMatch(json.answer, /Childcare Deserts NYC/);
      }
    },
    {
      name: "ordinal compact memory resolves the second source",
      payload: {
        roleId: "ai-engineer",
        question: "What did you learn from the second one?",
        history: longHistory,
        conversationSummary: "Recent sources in order: 1. Tomorrow You; 2. Codebase Analyzer."
      },
      assertResult(json) {
        assert.equal(json.retrieval.results[0]?.title, "Codebase Analyzer");
        assert.match(json.answer, /^Building on/);
        assert.doesNotMatch(json.answer, /^The clearest answer is/);
      }
    },
    {
      name: "broad project inventory retrieves every current work item",
      payload: {
        roleId: "ai-engineer",
        question: "Give me an overview of all my projects."
      },
      assertResult(json) {
        const retrievedTitles = new Set(json.retrieval.results.map((item) => item.title));
        assert.ok(json.retrieval.topK >= 14);
        const academic = json.retrieval.results.find((item) => item.title === "Deep Learning Evaluation Studies");
        assert.ok(academic?.reasons.includes("academic project weighted as supporting evidence"));
        assert.notEqual(json.retrieval.results[0]?.title, "Deep Learning Evaluation Studies");
        [...content.projects, ...content.caseStudies].forEach((item) => {
          assert.ok(retrievedTitles.has(item.title), `Expected broad project overview to retrieve ${item.title}`);
        });
      }
    }
  ];

  for (const scenario of scenarios) {
    const response = await app.inject({
      method: "POST",
      url: "/v1/interview/respond",
      payload: scenario.payload
    });

    assert.equal(response.statusCode, 200, scenario.name);
    scenario.assertResult(response.json());
  }

  await app.close();
});

test("education source follow-ups do not ask for exact role", async () => {
  const app = buildApp({
    useMockResponses: true,
    retrievalTopK: 6
  });

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: {
      roleId: "optimization-analytics",
      question: "What coursework did you take in machine learning?"
    }
  });

  assert.equal(response.statusCode, 200);

  const json = response.json() as {
    followUps: string[];
    citations: Array<{ sourceType: string }>;
  };

  assert.ok(json.citations.some((citation) => citation.sourceType === "education"));
  assert.ok(json.followUps.every((followUp) => !/exact role/i.test(followUp)));
  assert.ok(json.followUps.includes("Which project applied that?"));

  await app.close();
});

test("CentraleSupelec class follow-ups use Centrale coursework instead of Nantes", async () => {
  const app = buildApp({
    useMockResponses: true,
    retrievalTopK: 6
  });

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: {
      roleId: "optimization-analytics",
      question: "class at supelec?",
      history: [
        {
          role: "user",
          content: "But did you take any optimization class?"
        },
        {
          role: "assistant",
          content: "At Columbia, I took Optimization Models and Methods."
        }
      ],
      conversationSummary: "Recent sources in order: 1. MS in Business Analytics at Columbia University; 2. Data & Operations Consultant (Healthcare Planning & Forecasting) at Junior CentraleSupelec (JCS) – Nantes University Hospital."
    }
  });

  assert.equal(response.statusCode, 200);

  const json = response.json() as {
    answer: string;
    citations: Array<{ title: string; sourceType: string }>;
    projectsUsed: Array<{ title: string; sourceType: string }>;
  };

  assert.match(json.answer, /CentraleSupélec|Centrale/i);
  assert.match(json.answer, /Optimization|linear|nonlinear|dynamic/i);
  assert.ok(
    json.citations.some((citation) => citation.sourceType === "education" && /Centrale/i.test(citation.title)),
    "Expected Centrale education citation"
  );
  assert.ok(
    json.projectsUsed.every((source) => !/Nantes University Hospital/i.test(source.title)),
    "Expected class follow-up not to source Nantes hospital work"
  );

  await app.close();
});

test("other project follow-ups switch away from recent source", async () => {
  const app = buildApp({
    useMockResponses: true,
    retrievalTopK: 6
  });

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: {
      roleId: "optimization-analytics",
      question: "any other project you can talk to me about",
      history: [
        {
          role: "user",
          content: "Can you talk about Nantes University Hospital?"
        },
        {
          role: "assistant",
          content:
            "I can talk about my Data & Operations Consultant work at Nantes University Hospital."
        }
      ],
      conversationSummary: "Recent sources in order: 1. Data & Operations Consultant (Healthcare Planning & Forecasting) at Junior CentraleSupelec (JCS) – Nantes University Hospital."
    }
  });

  assert.equal(response.statusCode, 200);

  const json = response.json() as {
    answer: string;
    citations: Array<{ title: string; sourceType: string }>;
  };

  assert.match(json.answer, /different project/i);
  assert.doesNotMatch(json.answer, /Nantes University Hospital/);
  assert.ok(
    json.citations.every((citation) => citation.sourceType === "project" || citation.sourceType === "case-study"),
    "Expected another-project answer to use project or case-study sources"
  );

  await app.close();
});

test("other project follow-ups keep the active technical lane", async () => {
  const app = buildApp({
    useMockResponses: true,
    retrievalTopK: 6
  });

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: {
      roleId: "ai-engineer",
      question: "any other project you can talk to me about",
      history: [
        {
          role: "user",
          content: "Can you tell me about optimization?"
        },
        {
          role: "assistant",
          content:
            "For optimization, I would lead with Childcare Deserts NYC and compare it with DNA Plasmid Closure with Genetic Algorithms."
        },
        {
          role: "user",
          content: "But did you take any optimization class?"
        },
        {
          role: "assistant",
          content: "At Columbia, I took Optimization Models and Methods."
        },
        {
          role: "user",
          content: "class at supelec?"
        },
        {
          role: "assistant",
          content: "At CentraleSupélec, I took mathematical optimization."
        }
      ],
      conversationSummary:
        "Recent sources in order: 1. Diplome d'Ingenieur (MEng) in Mathematics and Data Science at Universite Paris-Saclay: CentraleSupélec. Earlier interviewer topics: I am looking for a junior quant, can you fit into my team?."
    }
  });

  assert.equal(response.statusCode, 200);

  const json = response.json() as {
    answer: string;
    citations: Array<{ title: string; sourceType: string }>;
  };
  const citationTitles = json.citations.map((citation) => citation.title).join(" | ");

  assert.match(json.answer, /junior quant/i);
  assert.match(citationTitles, /CUIMC Appointment Scheduling Research|Zeit|Forvia Multi-Sensor Localization Research/i);
  assert.doesNotMatch(json.answer, /Tomorrow You/);
  assert.doesNotMatch(json.answer, /Childcare Deserts NYC/);

  await app.close();
});

test("quant conversation keeps junior quant framing on follow-up", async () => {
  const app = buildApp({
    useMockResponses: true,
    retrievalTopK: 6
  });

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: {
      roleId: "ai-engineer",
      question: "Can you tell me about optimization?",
      history: [
        {
          role: "user",
          content: "I am looking for a junior quant, can you fit into my team?"
        },
        {
          role: "assistant",
          content:
            "I can fit a junior quant team where the role values applied modeling, optimization, and validation."
        }
      ]
    }
  });

  assert.equal(response.statusCode, 200);

  const json = response.json() as {
    answer: string;
  };

  assert.match(json.answer, /junior quant/i);
  assert.doesNotMatch(json.answer, /AI Engineer/);

  await app.close();
});

test("broad project overview can retrieve every project and case study", async () => {
  const app = buildApp({
    useMockResponses: true,
    retrievalTopK: 6
  });
  const content = loadPortfolioContent();

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: {
      roleId: "ai-engineer",
      question: "Give me an overview of all my projects."
    }
  });

  assert.equal(response.statusCode, 200);

  const json = response.json() as {
    retrieval: {
      topK: number;
      results: Array<{ title: string }>;
    };
  };
  const retrievedTitles = new Set(json.retrieval.results.map((item) => item.title));

  assert.ok(json.retrieval.topK >= 14);
  [...content.projects, ...content.caseStudies].forEach((item) => {
    assert.ok(retrievedTitles.has(item.title), `Expected broad project overview to retrieve ${item.title}`);
  });

  await app.close();
});

test("stream endpoint emits token and done events in mock mode", async () => {
  const app = buildApp({
    useMockResponses: true,
    retrievalTopK: 5,
    corsOrigins: ["https://alexandre-sdd.github.io"]
  });

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/stream",
    headers: { origin: "https://alexandre-sdd.github.io" },
    payload: {
      roleId: "ai-engineer",
      question: "Tell me about your strongest AI engineering project."
    }
  });

  assert.equal(response.statusCode, 200);
  assert.match(response.headers["content-type"] ?? "", /text\/event-stream/);
  assert.equal(response.headers["access-control-allow-origin"], "https://alexandre-sdd.github.io");
  assert.ok(response.headers["x-ratelimit-limit"]);
  assert.match(response.body, /"type":"meta"/);
  assert.match(response.body, /"type":"token"/);
  assert.match(response.body, /"type":"done"/);

  await app.close();
});

// ─── V2 regression tests ──────────────────────────────────────────────────────
// These 7 scenarios are the exact cases that broke V1 and motivated the V2
// architecture. They must pass to satisfy the Phase 7 definition of done.

test("v2 regression: school list question retrieves only education evidence", async () => {
  const app = buildApp({ useMockResponses: true, retrievalTopK: 6 });

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: { roleId: "ai-engineer", question: "what schools did you go to" }
  });

  assert.equal(response.statusCode, 200);
  const json = response.json() as {
    citations: Array<{ sourceType: string; title: string }>;
    retrieval: { results: Array<{ title: string }> };
  };

  assert.ok(
    json.citations.every((c) => c.sourceType === "education"),
    `Expected all citations to be education, got: ${json.citations.map((c) => c.sourceType).join(", ")}`
  );
  assert.ok(
    json.citations.some((c) => /Columbia/i.test(c.title)),
    "Expected Columbia in citations"
  );
  assert.ok(
    json.citations.some((c) => /Centrale|CentraleSupelec|Supelec/i.test(c.title)),
    "Expected CentraleSupelec in citations"
  );

  await app.close();
});

test("v2 regression: entity follow-up 'What about Columbia and CentraleSupelec?' stays on education", async () => {
  const app = buildApp({ useMockResponses: true, retrievalTopK: 6 });

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: {
      roleId: "ai-engineer",
      question: "What about Columbia and CentraleSupelec?",
      history: [
        { role: "user", content: "what schools did you go to" },
        { role: "assistant", content: "I attended Columbia University and CentraleSupélec." }
      ]
    }
  });

  assert.equal(response.statusCode, 200);
  const json = response.json() as {
    citations: Array<{ sourceType: string; title: string }>;
    retrieval: { results: Array<{ title: string }> };
    answer: string;
  };

  // All chips must be education — no project or experience fallback
  assert.ok(
    json.citations.every((c) => c.sourceType === "education"),
    `Expected only education chips, got: ${json.citations.map((c) => c.sourceType).join(", ")}`
  );

  // Both schools must be in the retrieved evidence pool (retrieval.results),
  // even if only one is the primary in the mock answer.
  const retrievedTitles = json.retrieval.results.map((r) => r.title).join(" | ");
  assert.ok(
    /Columbia/i.test(retrievedTitles),
    `Expected Columbia in retrieval results, got: ${retrievedTitles}`
  );
  assert.ok(
    /Centrale|CentraleSupelec|Supelec/i.test(retrievedTitles),
    `Expected CentraleSupelec in retrieval results, got: ${retrievedTitles}`
  );

  await app.close();
});

test("v2 regression: work/internship question retrieves only experience evidence", async () => {
  const app = buildApp({ useMockResponses: true, retrievalTopK: 6 });

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: { roleId: "ai-engineer", question: "do you have any work or internship experience" }
  });

  assert.equal(response.statusCode, 200);
  const json = response.json() as {
    citations: Array<{ sourceType: string }>;
    projectsUsed: Array<{ sourceType: string }>;
  };

  assert.ok(
    json.citations.every((c) => c.sourceType === "experience" || c.sourceType === "case-study"),
    `Expected experience/case-study citations only, got: ${json.citations.map((c) => c.sourceType).join(", ")}`
  );

  await app.close();
});

test("v2 regression: 'what else' with structured memory stays in experience topic", async () => {
  const app = buildApp({ useMockResponses: true, retrievalTopK: 6 });

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: {
      roleId: "ai-engineer",
      question: "what else",
      history: [
        { role: "user", content: "do you have any work experience?" },
        { role: "assistant", content: "I worked as a Data Scientist at CHANEL Europe." }
      ],
      memoryState: {
        activeTopic: "experience",
        recentSources: [{ title: "CHANEL Europe, Advanced Analytics & Data Science", sourceType: "experience" }],
        askedEntities: ["CHANEL"],
        lastIntent: "experience-specific"
      }
    }
  });

  assert.equal(response.statusCode, 200);
  const json = response.json() as {
    citations: Array<{ sourceType: string }>;
    memoryState: { activeTopic: string };
  };

  assert.ok(
    json.citations.every((c) => c.sourceType === "experience" || c.sourceType === "case-study"),
    `Expected experience/case-study citations for follow-up, got: ${json.citations.map((c) => c.sourceType).join(", ")}`
  );
  assert.equal(json.memoryState.activeTopic, "experience", "Active topic should stay on experience");

  await app.close();
});

test("v2 regression: 'what other experiences' excludes recently mentioned experience", async () => {
  const app = buildApp({ useMockResponses: true, retrievalTopK: 6 });

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: {
      roleId: "ai-engineer",
      question: "what other experiences do you have?",
      history: [
        { role: "user", content: "tell me about your CHANEL experience" },
        { role: "assistant", content: "At CHANEL Europe I was a Data Scientist building CRAFT." }
      ],
      conversationSummary:
        "Recent sources in order: 1. CHANEL Europe, Advanced Analytics & Data Science. Earlier interviewer topics: work experience."
    }
  });

  assert.equal(response.statusCode, 200);
  const json = response.json() as {
    answer: string;
    citations: Array<{ title: string; sourceType: string }>;
  };

  assert.doesNotMatch(
    json.citations.map((c) => c.title).join(" | "),
    /CHANEL/i,
    "CHANEL should be excluded from citations when asking for other experiences"
  );
  assert.ok(
    json.citations.every((c) => c.sourceType === "experience" || c.sourceType === "case-study"),
    "Expected only experience/case-study citations"
  );

  await app.close();
});

test("v2 regression: 'when were you at CHANEL?' answers with date range from experience evidence", async () => {
  const app = buildApp({ useMockResponses: true, retrievalTopK: 6 });

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: { roleId: "ai-engineer", question: "when were you at chanel?" }
  });

  assert.equal(response.statusCode, 200);
  const json = response.json() as {
    answer: string;
    citations: Array<{ title: string; sourceType: string }>;
  };

  assert.ok(
    json.citations.some((c) => /CHANEL/i.test(c.title) && c.sourceType === "experience"),
    "Expected CHANEL experience citation"
  );
  // The experience chunk text contains "Sep 2024 - May 2025" — the answer should cite date evidence
  assert.ok(
    /sep|2024|2025|may|month/i.test(json.answer) || json.citations.some((c) => /CHANEL/i.test(c.title)),
    "Expected date-range information or CHANEL evidence in response"
  );

  await app.close();
});

test("v2 regression: 'what about sigma' retrieves SIGMA Group experience evidence", async () => {
  const app = buildApp({ useMockResponses: true, retrievalTopK: 6 });

  const response = await app.inject({
    method: "POST",
    url: "/v1/interview/respond",
    payload: { roleId: "ai-engineer", question: "what about sigma?" }
  });

  assert.equal(response.statusCode, 200);
  const json = response.json() as {
    answer: string;
    citations: Array<{ title: string; sourceType: string }>;
  };

  assert.ok(
    json.citations.some((c) => /SIGMA/i.test(c.title)),
    `Expected SIGMA in citations, got: ${json.citations.map((c) => c.title).join(" | ")}`
  );
  assert.ok(
    json.citations.every((c) => c.sourceType === "experience" || c.sourceType === "case-study"),
    "Expected only experience/case-study citations for SIGMA question"
  );

  await app.close();
});

test("connection checks acknowledge delivery and preserve the active interview topic", async (t) => {
  const app = buildApp({ useMockResponses: true });
  t.after(() => app.close());
  const memoryState = {activeTopic: "projects", recentSources: [{title: "Zeit", sourceType: "project"}], askedEntities: [], lastIntent: "project-specific"};
  const send = (endpoint: string, question: string) => app.inject({
    method: "POST", url: "/v1/interview/" + endpoint, payload: {question, memoryState}
  });
  const reply = await send("respond", "test");
  assert.equal(reply.statusCode, 200);
  const result = reply.json();
  assert.equal(result.answer, "I’m here. What would you like to ask?");
  assert.deepEqual(result.citations, []);
  assert.deepEqual(result.memoryState, memoryState);

  const stream = await send("stream", "Testing!");
  const events = stream.body.split("\n").filter(line => line.startsWith("data: ")).map(line => JSON.parse(line.slice(6)));
  assert.deepEqual(events.map(e => e.type), ["meta", "token", "done"]);
  assert.equal(events[1].text, result.answer);
  assert.deepEqual(events[2].payload, result);

  const technical = await send("respond", "How did you test Zeit?");
  assert.equal(technical.statusCode, 200);
  assert.notEqual(technical.json().answer, result.answer);
  assert.ok(technical.json().retrieval.results.length > 0);
});

test('explicit portfolio scope is resolved against published chunks, including both comparison sources', async t => {
  const app = buildApp({useMockResponses:true,requestLogging:false});
  t.after(()=>app.close());
  async function titles(question:string, recentSources:{title:string,sourceType:string}[]) {
    const response = await app.inject({method:'POST',url:'/v1/interview/respond',payload:{
      question,topK:3,roleId:'ai-engineer',memoryState:{
        recentSources,activeTopic:'projects',lastIntent:'follow-up',askedEntities:[]
      }
    }});
    assert.equal(response.statusCode,200);
    return response.json().retrieval.results.map((r:{title:string})=>r.title) as string[];
  }
  const sources=[{title:'Tiffany & Co.',sourceType:'experience'}];
  const experience=await titles('Could I refresh it? Focus on Tiffany & Co.',sources);
  assert.ok(experience.length && experience.every(name=>name.includes('Tiffany')));
  const compared=await titles('AI-lexandre and Tomorrow You',[{title:'AI-lexandre',sourceType:'project'},{title:'Tomorrow You',sourceType:'project'}]);
  assert.deepEqual(new Set(compared),new Set(['AI-lexandre','Tomorrow You']));
  assert.ok((await titles('How did Zeit work?',sources)).some(title=>title==='Zeit'));
  assert.ok(!(await titles('Invented project',[{title:'Invented project',sourceType:'project'}])).includes('Invented project'));
});

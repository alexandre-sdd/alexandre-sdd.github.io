import { isIP } from "node:net";
import Fastify from "fastify";
import cors from "@fastify/cors";

import { loadConfig, type AppConfig } from "./config.js";
import { EvidenceSearchQuerySchema, InterviewRequestSchema } from "./schemas.js";
import { createInterviewService, type LlmService } from "./services/interview-service.js";
import { createOpenAiInterviewService } from "./services/openai-service.js";

function parseRateLimitWindow(value: string): number {
  const match = /^(\d+)\s*(ms|millisecond|milliseconds|s|sec|second|seconds|m|min|minute|minutes)?$/.exec(value.trim().toLowerCase());
  if (!match) return 60_000;

  const amount = Number(match[1]);
  const unit = match[2] ?? "ms";
  const window = amount * (unit.startsWith("s") ? 1000 : /^(m|min|minutes?)$/.test(unit) ? 60_000 : 1);
  return Number.isSafeInteger(window) && window > 0 ? window : 60_000;
}

export function buildApp(overrides?: Partial<AppConfig>, llmOverride?: LlmService) {
  const config = { ...loadConfig(), ...overrides };
  const rateLimitWindowMs = parseRateLimitWindow(config.rateLimitTimeWindow);
  const rateLimitHits = new Map<string, { count: number; resetAt: number }>();
  const app = Fastify({
    logger: config.requestLogging ? { level: config.logLevel } : false,
    // Fastify's default request logs can include query strings and parser errors.
    disableRequestLogging: true,
    // Production ingress appends the client IP. Never use a caller-supplied prefix.
    trustProxy: config.trustRailwayProxy ? 1 : false,
    bodyLimit: 256 * 1024
  });
  const llm = llmOverride ?? (config.useMockResponses
    ? { async generate() { throw new Error("Generation disabled in mock mode"); } }
    : createOpenAiInterviewService(config));
  const interviewService = createInterviewService(config, llm);

  const allowedOrigin = (origin?: string) =>
    origin === undefined || config.corsOrigins.includes("*") || config.corsOrigins.includes(origin);
  app.register(cors, {
    origin: (origin, callback) => callback(null, allowedOrigin(origin))
  });

  // Even malformed JSON and unexpected errors must not echo input or provider details.
  app.setErrorHandler((error, request, reply) => {
    const status = error instanceof Error && "statusCode" in error ? error.statusCode : undefined;
    if (typeof status === "number" && status >= 400 && status < 500) {
      return reply.code(status).send({ error: "Invalid request" });
    }
    request.log.error("Interview API request failed");
    return reply.code(500).send({ error: "Interview service unavailable" });
  });
  app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: "Not found" }));
  if (config.requestLogging) {
    app.addHook("onResponse", async (request, reply) => {
      request.log.info({
        route: request.routeOptions.url,
        statusCode: reply.statusCode,
        elapsedMs: Math.round(reply.elapsedTime)
      }, "Interview API request completed");
    });
  }

  app.addHook("onRequest", async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (request.method === "POST" && !allowedOrigin(request.headers.origin)) {
      return reply.code(403).send({ error: "Origin not allowed" });
    }
    if (config.rateLimitMax <= 0) return;

    const now = Date.now();
    // Fixed windows expire in insertion order. Do not retain client IPs indefinitely.
    for (const [key, bucket] of rateLimitHits) {
      if (bucket.resetAt > now) break;
      rateLimitHits.delete(key);
    }
    const key = isIP(request.ip) ? request.ip : request.raw.socket.remoteAddress ?? "unknown";
    const bucket = rateLimitHits.get(key) ?? { count: 0, resetAt: now + rateLimitWindowMs };
    bucket.count += 1;
    rateLimitHits.set(key, bucket);

    const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    reply.header("x-ratelimit-limit", String(config.rateLimitMax));
    reply.header("x-ratelimit-remaining", String(Math.max(0, config.rateLimitMax - bucket.count)));
    reply.header("x-ratelimit-reset", String(retryAfter));

    if (bucket.count > config.rateLimitMax) {
      reply.header("retry-after", String(retryAfter));
      return reply.code(429).send({
        error: "Rate limit exceeded",
        message: `Too many requests. Try again in ${retryAfter} seconds.`,
        retryAfter
      });
    }
  });

  app.get("/", async () => ({
    ok: true,
    service: "portfolio-interview-api",
    mode: config.useMockResponses ? "mock" : "openai",
    model: config.openaiModel,
    endpoints: {
      health: "/v1/health",
      config: "/v1/config",
      evidenceSearch: "/v1/evidence/search?q=ai%20project",
      respond: "/v1/interview/respond",
      stream: "/v1/interview/stream"
    }
  }));

  app.get("/v1/health", async () => ({
    ok: true,
    mode: config.useMockResponses ? "mock" : "openai",
    model: config.openaiModel
  }));

  app.get("/v1/config", async () => interviewService.getConfigPayload());

  app.get("/v1/evidence/search", async (request, reply) => {
    const query = EvidenceSearchQuerySchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: "Invalid search query" });
    const { q, roleId, topK } = query.data;
    return { results: await interviewService.searchEvidence(q, roleId, topK) };
  });

  app.post("/v1/interview/respond", async (request, reply) => {
    const body = InterviewRequestSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: "Invalid interview payload" });
    return interviewService.answerQuestion(body.data);
  });

  app.post("/v1/interview/stream", async (request, reply) => {
    const body = InterviewRequestSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: "Invalid interview payload" });

    // Hijacking skips Fastify's header flush. Preserve CORS and rate-limit headers.
    reply.hijack();
    for (const [name, value] of Object.entries(reply.getHeaders())) {
      if (value !== undefined) reply.raw.setHeader(name, value);
    }
    reply.raw.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    reply.raw.setHeader("Cache-Control", "no-store, no-transform");
    reply.raw.setHeader("Connection", "keep-alive");
    reply.raw.setHeader("X-Accel-Buffering", "no");
    reply.raw.flushHeaders?.();
    reply.raw.socket?.setNoDelay?.(true);

    const emit = async (event: unknown) => {
      if (reply.raw.destroyed) throw new Error("Stream closed");
      reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);
    };
    try {
      await interviewService.streamQuestion(body.data, emit);
    } catch {
      request.log.error("Interview stream failed");
      if (!reply.raw.destroyed) await emit({ type: "error", message: "Failed to stream interview answer" });
    } finally {
      reply.raw.end();
    }
  });

  return app;
}

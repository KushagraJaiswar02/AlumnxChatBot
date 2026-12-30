import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { healthResponse } from "@alumnx/shared";
import express, { type ErrorRequestHandler } from "express";
import type { Environment } from "./config/env.js";
import { createRateLimit } from "./middleware/rate-limit.js";
import { RequestError } from "./lib/http.js";
import { createAdminRouter } from "./modules/admin/router.js";
import { createMeteredGemini } from "./modules/analytics/metered-gemini.js";
import { createAnalyticsRouter } from "./modules/analytics/router.js";
import { createSentimentRecorder } from "./modules/analytics/sentiment.js";
import { auditDenials, authenticate } from "./modules/auth/authenticate.js";
import { createPlatformRouter } from "./modules/auth/router.js";
import { createOrchestrator } from "./modules/conversations/orchestrator.js";
import { createConversationRouter } from "./modules/conversations/router.js";
import { createCareerAdvisor } from "./modules/jobs/advisor.js";
import { createJobsRouter } from "./modules/jobs/router.js";
import { createKnowledgeOrchestrator } from "./modules/knowledge/answer.js";
import { createResumeRouter } from "./modules/resumes/router.js";

// Present after a production build. In development Vite serves the frontend.
const webBuild = fileURLToPath(new URL("../../web/dist", import.meta.url));

function configuredOrchestrator(
  env: Environment,
  models: ReturnType<typeof createMeteredGemini>,
) {
  if (
    !env.GEMINI_API_KEY ||
    !env.GEMINI_FLASH_MODEL ||
    !env.GEMINI_EMBEDDING_MODEL ||
    !env.QDRANT_URL
  )
    return undefined;
  return createOrchestrator(
    createKnowledgeOrchestrator(env, models),
    createCareerAdvisor(env, models),
  );
}

export function createApp(
  log: (entry: object) => void = console.info,
  environment?: Environment,
) {
  const app = express();
  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.set({
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
    });
    next();
  });
  // Static files are served before request logging, which covers the API only.
  app.use(express.static(webBuild));
  app.use((req, res, next) => {
    const start = performance.now();
    const requestId = randomUUID();
    res.setHeader("X-Request-Id", requestId);
    res.locals.requestId = requestId;
    res.on("finish", () => {
      log({
        requestId,
        method: req.method,
        status: res.statusCode,
        durationMs: Math.round(performance.now() - start),
      });
    });
    next();
  });

  app.use(express.json({ limit: "64kb" }));
  app.get("/api/health", (_req, res) => {
    res.json(healthResponse.parse({ status: "ok" }));
  });

  if (environment) {
    // Without this, every visitor behind the host's proxy shares one rate limit.
    app.set("trust proxy", environment.TRUST_PROXY_HOPS ?? 0);
    app.use("/api", createRateLimit({ limit: 240, windowMs: 60_000 }));
    app.use("/api", auditDenials(environment, log));
    app.use("/api", authenticate(environment));
    app.use("/api", createPlatformRouter(environment));
    app.use("/api", createAnalyticsRouter(environment));
    app.use("/api", createAdminRouter(environment));
    const models = createMeteredGemini(environment);
    const orchestrator = configuredOrchestrator(environment, models);
    app.use(
      "/api/conversations",
      createConversationRouter(environment, {
        orchestrator,
        onFollowUp: orchestrator
          ? createSentimentRecorder(environment, models, log)
          : undefined,
      }),
    );
    app.use("/api", createResumeRouter(environment, models));
    app.use("/api", createJobsRouter(environment));
  }

  app.use((_req, res) => {
    res.status(404).json({
      error: {
        code: "NOT_FOUND",
        message: "Route not found.",
        requestId: res.locals.requestId,
      },
    });
  });

  const errorHandler: ErrorRequestHandler = (
    error: unknown,
    _req,
    res,
    next,
  ) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    const parserType =
      error instanceof Error && "type" in error ? error.type : undefined;
    const reported = error instanceof RequestError ? error.cause : error;
    if (reported && !parserType)
      log({
        requestId: res.locals.requestId,
        error: reported instanceof Error ? reported.message : "Unknown error",
      });
    const failure =
      error instanceof RequestError
        ? error
        : parserType === "entity.too.large"
          ? {
              status: 413,
              code: "PAYLOAD_TOO_LARGE",
              message: "Request body is too large.",
            }
          : parserType === "entity.parse.failed"
            ? {
                status: 400,
                code: "INVALID_JSON",
                message: "Request body is not valid JSON.",
              }
            : {
                status: 500,
                code: "INTERNAL_ERROR",
                message: "An unexpected error occurred.",
              };
    res.status(failure.status).json({
      error: {
        code: failure.code,
        message: failure.message,
        requestId: res.locals.requestId,
      },
    });
  };
  app.use(errorHandler);
  return app;
}

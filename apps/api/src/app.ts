import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { healthResponse } from "@alumnx/shared";
import express, { type ErrorRequestHandler } from "express";

export function createApp(log: (entry: object) => void = console.info) {
  const app = express();
  app.disable("x-powered-by");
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
    const failure =
      parserType === "entity.too.large"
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

import type { Request, RequestHandler, Response } from "express";
import { platformError } from "../modules/auth/authenticate.js";

interface RateLimitOptions {
  limit: number;
  windowMs: number;
  key?: (req: Request, res: Response) => string | undefined;
  maxKeys?: number;
}

export function createRateLimit({
  limit,
  windowMs,
  key = (req) => req.ip,
  maxKeys = 10_000,
}: RateLimitOptions): RequestHandler {
  const counts = new Map<string, number>();
  let resetAt = 0;

  return (req, res, next) => {
    const now = Date.now();
    if (now >= resetAt) {
      counts.clear();
      resetAt = now + windowMs;
    }

    const identity = key(req, res) ?? req.socket.remoteAddress ?? "unknown";
    const count = counts.get(identity);

    if (
      (count ?? 0) >= limit ||
      (count === undefined && counts.size >= maxKeys)
    ) {
      res.set("Retry-After", String(Math.ceil((resetAt - now) / 1_000)));
      return platformError(
        res,
        429,
        "RATE_LIMITED",
        "Too many requests. Try again shortly.",
      );
    }
    counts.set(identity, (count ?? 0) + 1);
    next();
  };
}

import { z } from "zod";
import type { Response } from "express";
import type { Actor } from "../modules/auth/authenticate.js";

export class RequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    cause?: unknown,
  ) {
    super(message, { cause });
  }
}

export function notFound(subject: string) {
  return new RequestError(404, "NOT_FOUND", subject + " not found.");
}

export function parseInput<Schema extends z.ZodType>(
  schema: Schema,
  value: unknown,
  message: string,
): z.infer<Schema> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new RequestError(400, "INVALID_INPUT", message);
  return parsed.data;
}

export function currentActor(res: Response): Actor {
  return res.locals.actor;
}

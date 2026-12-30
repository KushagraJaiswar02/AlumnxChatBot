import { profile } from "@alumnx/shared";
import type { RequestHandler, Response } from "express";
import type { z } from "zod";
import {
  createAdminSupabase,
  createRequestSupabase,
} from "../../config/clients.js";
import type { Environment } from "../../config/env.js";
import { recordAudit } from "../analytics/events.js";

type Profile = z.infer<typeof profile>;
export type Actor = Pick<Profile, "id" | "role" | "status"> & {
  accessToken: string;
};

export function platformError(
  res: Response,
  status: number,
  code: string,
  message: string,
) {
  res.status(status).json({
    error: { code, message, requestId: res.locals.requestId },
  });
}

// Records suspended accounts and disallowed roles that were refused.
export function auditDenials(
  env: Environment,
  log: (entry: object) => void,
): RequestHandler {
  return (req, res, next) => {
    const detail = req.method + " " + req.path.slice(0, 200);
    res.on("finish", () => {
      const actorId: string | undefined = res.locals.deniedAccountId;
      if (!actorId) return;
      void Promise.resolve()
        .then(() =>
          recordAudit(createAdminSupabase(env), {
            actorId,
            requestId: res.locals.requestId,
            targetId: null,
            action: "ACCESS_DENIED",
            detail,
            success: false,
            createdAt: new Date().toISOString(),
          }),
        )
        .catch(() =>
          log({
            requestId: res.locals.requestId,
            error: "Could not record an access denial.",
          }),
        );
    });
    next();
  };
}

export function authenticate(env: Environment): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer +([^\s,]+)$/i.exec(
      req.header("Authorization") ?? "",
    )?.[1];
    if (!token) {
      res.set("WWW-Authenticate", "Bearer");
      return platformError(res, 401, "AUTH_REQUIRED", "Sign in to continue.");
    }
    if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
      return platformError(
        res,
        503,
        "AUTH_UNAVAILABLE",
        "Sign-in is unavailable.",
      );
    }

    const client = createRequestSupabase(env, token);
    const { data: identity, error: authError } =
      await client.auth.getUser(token);
    if (authError || !identity.user) {
      if (authError && (!authError.status || authError.status >= 500)) {
        return platformError(
          res,
          503,
          "AUTH_UNAVAILABLE",
          "Sign-in is unavailable.",
        );
      }
      res.set("WWW-Authenticate", "Bearer");
      return platformError(
        res,
        401,
        "INVALID_SESSION",
        "Your session is invalid or expired.",
      );
    }

    const { data: row, error: profileError } = await client
      .from("profiles")
      .select("id, role, status, displayName:display_name")
      .eq("id", identity.user.id)
      .maybeSingle();
    if (profileError) {
      return platformError(
        res,
        503,
        "PROFILE_UNAVAILABLE",
        "Your account could not be loaded.",
      );
    }
    if (!row) {
      return platformError(
        res,
        403,
        "PROFILE_REQUIRED",
        "An active account is required.",
      );
    }
    const account = profile.parse(row);
    if (account.status !== "ACTIVE") {
      res.locals.deniedAccountId = account.id;
      return platformError(
        res,
        403,
        "ACCOUNT_SUSPENDED",
        "This account is suspended.",
      );
    }

    const actor: Actor = {
      id: account.id,
      role: account.role,
      status: account.status,
      accessToken: token,
    };
    res.locals.actor = actor;
    res.locals.profile = account;
    next();
  };
}

export function requireRole(...roles: Actor["role"][]): RequestHandler {
  return (_req, res, next) => {
    const actor: Actor | undefined = res.locals.actor;
    if (!actor) {
      return platformError(res, 401, "AUTH_REQUIRED", "Sign in to continue.");
    }
    if (actor.status !== "ACTIVE" || !roles.includes(actor.role)) {
      res.locals.deniedAccountId = actor.id;
      return platformError(
        res,
        403,
        "FORBIDDEN",
        "You do not have permission to do that.",
      );
    }
    next();
  };
}

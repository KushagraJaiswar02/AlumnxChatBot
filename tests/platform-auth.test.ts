import { once } from "node:events";
import type { Server } from "node:http";
import type { SupabaseClient } from "@supabase/supabase-js";
import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Environment } from "../apps/api/src/config/env.js";
import { createRateLimit } from "../apps/api/src/middleware/rate-limit.js";
import { recordUsage } from "../apps/api/src/modules/analytics/events.js";
import { authenticate } from "../apps/api/src/modules/auth/authenticate.js";
import { provisionAdmin } from "../apps/api/src/modules/auth/provision-admin.js";
import { createPlatformRouter } from "../apps/api/src/modules/auth/router.js";

const fixture = vi.hoisted(() => ({
  getUser: vi.fn(),
  readProfile: vi.fn(),
  updateProfile: vi.fn(),
  inviteUser: vi.fn(),
  getUserById: vi.fn(),
  audit: vi.fn(),
}));

vi.mock("../apps/api/src/config/clients.js", () => ({
  createRequestSupabase: () => ({
    auth: { getUser: fixture.getUser },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: fixture.readProfile }) }),
    }),
  }),
  createAdminSupabase: () => ({
    auth: {
      admin: {
        inviteUserByEmail: fixture.inviteUser,
        getUserById: fixture.getUserById,
      },
    },
    from: (table: string) =>
      table === "audit_events"
        ? { insert: fixture.audit }
        : { update: fixture.updateProfile },
  }),
}));

const env: Environment = {
  HOST: "127.0.0.1",
  PORT: 3001,
  QDRANT_COLLECTION: "fixture",
  SUPABASE_URL: "https://fixture.example.invalid",
  SUPABASE_PUBLISHABLE_KEY: "test-fixture-key",
};
const userId = "00000000-0000-4000-8000-000000000011";
const requestId = "00000000-0000-4000-8000-000000000012";
const invitedId = "00000000-0000-4000-8000-000000000013";
const activeUser = {
  id: userId,
  role: "USER",
  status: "ACTIVE",
  displayName: "Current user",
};
const authorization = { Authorization: "Bearer fixture-token" };
let server: Server;

async function serve(app: ReturnType<typeof express>) {
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Test application has no TCP address");
  return "http://127.0.0.1:" + address.port;
}

function setProfileUpdate(result: object) {
  const filters: Record<string, unknown> = {};
  const query = {
    eq: (column: string, value: unknown) => {
      filters[column] = value;
      return query;
    },
    select: () => ({
      maybeSingle: async () => ({ data: result, error: null }),
    }),
  };
  fixture.updateProfile.mockReturnValue(query);
  return filters;
}

async function platformEndpoint() {
  const app = express();
  app.use(express.json());
  app.use((_req, res, next) => {
    res.locals.requestId = requestId;
    next();
  });
  app.use("/api", authenticate(env), createPlatformRouter(env));
  return (await serve(app)) + "/api";
}

function send(base: string, path: string, method: string, input: object) {
  return fetch(base + path, {
    method,
    headers: { ...authorization, "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  fixture.getUser.mockResolvedValue({
    data: { user: { id: userId, user_metadata: { role: "ADMIN" } } },
    error: null,
  });
  fixture.readProfile.mockResolvedValue({ data: activeUser, error: null });
  fixture.audit.mockResolvedValue({ error: null });
});

afterEach(async () => {
  if (server?.listening) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

describe("platform authentication and roles", () => {
  it("rejects missing credentials before contacting Supabase", async () => {
    const base = await platformEndpoint();
    const response = await fetch(base + "/me");
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({
      error: { requestId, code: "AUTH_REQUIRED" },
    });
    expect(fixture.getUser).not.toHaveBeenCalled();
  });

  it("rejects a session that Supabase does not verify", async () => {
    fixture.getUser.mockResolvedValue({
      data: { user: null },
      error: { status: 401 },
    });
    const base = await platformEndpoint();
    const response = await fetch(base + "/me", { headers: authorization });
    expect(response.status).toBe(401);
    expect(fixture.getUser).toHaveBeenCalledWith("fixture-token");
    expect(fixture.readProfile).not.toHaveBeenCalled();
  });

  it("returns the database profile and rejects suspended accounts", async () => {
    const base = await platformEndpoint();
    const active = await fetch(base + "/me", { headers: authorization });
    expect(active.status).toBe(200);
    expect(await active.json()).toEqual(activeUser);

    fixture.readProfile.mockResolvedValue({
      data: { ...activeUser, status: "SUSPENDED" },
      error: null,
    });
    const suspended = await fetch(base + "/me", { headers: authorization });
    expect(suspended.status).toBe(403);
    expect(await suspended.json()).toMatchObject({
      error: { code: "ACCOUNT_SUSPENDED" },
    });
  });

  it("changes only the authenticated owner's display name", async () => {
    const filters = setProfileUpdate({
      ...activeUser,
      displayName: "Edited name",
    });
    const base = await platformEndpoint();
    const rejected = await send(base, "/me", "PATCH", {
      displayName: "Edited name",
      role: "ADMIN",
    });
    expect(rejected.status).toBe(400);
    expect(fixture.updateProfile).not.toHaveBeenCalled();

    const updated = await send(base, "/me", "PATCH", {
      displayName: " Edited name ",
    });
    expect(updated.status).toBe(200);
    expect(await updated.json()).toEqual({
      ...activeUser,
      displayName: "Edited name",
    });
    expect(filters).toEqual({ id: userId, status: "ACTIVE" });
    expect(fixture.updateProfile).toHaveBeenCalledWith({
      display_name: "Edited name",
    });
  });

  it("prevents staff from sending invitations, even with admin metadata in the token identity", async () => {
    fixture.readProfile.mockResolvedValue({
      data: { ...activeUser, role: "STAFF" },
      error: null,
    });
    const base = await platformEndpoint();
    const denied = await send(base, "/admin/staff/invitations", "POST", {
      email: "staff@example.invalid",
    });
    expect(denied.status).toBe(403);
    expect(fixture.inviteUser).not.toHaveBeenCalled();
    expect(fixture.updateProfile).not.toHaveBeenCalled();
  });

  it("grants staff only to the account returned by Supabase and records the result", async () => {
    fixture.readProfile.mockResolvedValue({
      data: { ...activeUser, role: "ADMIN" },
      error: null,
    });
    fixture.inviteUser.mockResolvedValue({
      data: { user: { id: invitedId } },
      error: null,
    });
    const newStaff = { ...activeUser, id: invitedId, role: "STAFF" };
    const filters = setProfileUpdate(newStaff);
    const base = await platformEndpoint();
    const response = await send(base, "/admin/staff/invitations", "POST", {
      email: "staff@example.invalid",
    });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(newStaff);
    expect(filters).toEqual({ id: invitedId, role: "USER", status: "ACTIVE" });
    expect(fixture.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        actor_id: userId,
        target_id: invitedId,
        action: "STAFF_INVITATION_COMPLETED",
        success: true,
        request_id: requestId,
      }),
    );
  });

  it("provisions admin access on the server only after verifying the target account", async () => {
    fixture.getUserById.mockResolvedValue({
      data: { user: { id: userId } },
      error: null,
    });
    await expect(provisionAdmin(env, userId, requestId)).rejects.toThrow(
      "verified account",
    );
    expect(fixture.updateProfile).not.toHaveBeenCalled();

    fixture.getUserById.mockResolvedValue({
      data: {
        user: { id: userId, email_confirmed_at: "2026-12-30T00:00:00Z" },
      },
      error: null,
    });
    const promoted = { ...activeUser, role: "ADMIN" };
    const filters = setProfileUpdate(promoted);
    await expect(provisionAdmin(env, userId, requestId)).resolves.toEqual(
      promoted,
    );
    expect(filters).toEqual({ id: userId, status: "ACTIVE" });
    expect(fixture.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        actor_id: null,
        target_id: userId,
        action: "ADMIN_PROVISIONED",
        request_id: requestId,
      }),
    );
  });
});

it("limits requests by key and sends a retry interval", async () => {
  const app = express();
  app.use(
    createRateLimit({ limit: 1, windowMs: 60_000, key: (req) => req.path }),
  );
  app.get(["/a", "/b"], (_req, res) => res.sendStatus(204));
  const base = await serve(app);

  expect((await fetch(base + "/a")).status).toBe(204);
  const limited = await fetch(base + "/a");
  expect(limited.status).toBe(429);
  expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
  expect((await fetch(base + "/b")).status).toBe(204);
});

it("upserts usage by call ID and preserves unknown usage and cost as null", async () => {
  const upsert = vi.fn().mockResolvedValue({ error: null });
  const from = vi.fn().mockReturnValue({ upsert });
  const client = { from } as unknown as SupabaseClient;
  await recordUsage(client, {
    requestId,
    callId: invitedId,
    userId,
    conversationId: null,
    messageId: null,
    workflow: "knowledge",
    stage: "answer",
    model: "fixture-model",
    inputTokens: null,
    outputTokens: null,
    totalTokens: null,
    estimatedCostUsd: null,
    pricingVersion: null,
    durationMs: 5,
    success: false,
    createdAt: "2026-12-30T00:00:00Z",
  });
  expect(from).toHaveBeenCalledWith("usage_events");
  expect(upsert).toHaveBeenCalledWith(
    expect.objectContaining({
      call_id: invitedId,
      request_id: requestId,
      input_tokens: null,
      estimated_cost_usd: null,
    }),
    { onConflict: "call_id", ignoreDuplicates: true },
  );
});

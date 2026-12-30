import { once } from "node:events";
import type { Server } from "node:http";
import express from "express";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Environment } from "../apps/api/src/config/env.js";
import { createSentimentRecorder } from "../apps/api/src/modules/analytics/sentiment.js";
import {
  auditDenials,
  authenticate,
} from "../apps/api/src/modules/auth/authenticate.js";
import { createPlatformRouter } from "../apps/api/src/modules/auth/router.js";
import { AuthScreen } from "../apps/web/src/auth";
import { MessageList } from "../apps/web/src/message-list";
import { combineStages } from "../apps/web/src/usage-readout";

const fixture = vi.hoisted(() => ({
  profile: { role: "USER", status: "ACTIVE" },
  audit: vi.fn(),
  sentiment: vi.fn(),
  files: [] as { name: string }[],
  removeFiles: vi.fn(),
  deleteUser: vi.fn(),
}));
const userId = "00000000-0000-4000-8000-000000000011";
const requestId = "00000000-0000-4000-8000-000000000012";
const questionId = "00000000-0000-4000-8000-000000000021";
const answerId = "00000000-0000-4000-8000-000000000022";
const conversationId = "00000000-0000-4000-8000-000000000023";

vi.mock("../apps/api/src/config/clients.js", () => ({
  createRequestSupabase: () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: userId } }, error: null }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { id: userId, displayName: null, ...fixture.profile },
            error: null,
          }),
        }),
      }),
    }),
  }),
  createAdminSupabase: () => ({
    auth: { admin: { deleteUser: fixture.deleteUser } },
    storage: {
      from: () => ({
        list: async () => ({ data: fixture.files, error: null }),
        remove: fixture.removeFiles,
      }),
    },
    from: (table: string) =>
      table === "audit_events"
        ? { insert: fixture.audit }
        : { upsert: fixture.sentiment },
  }),
}));

const env: Environment = {
  HOST: "127.0.0.1",
  PORT: 3001,
  QDRANT_COLLECTION: "fixture",
  SUPABASE_URL: "https://fixture.example.invalid",
  SUPABASE_PUBLISHABLE_KEY: "test-fixture-key",
  GEMINI_FLASH_MODEL: "fixture-model",
};
let server: Server | undefined;

async function call(method: string, path: string) {
  const app = express();
  app.use((_req, res, next) => {
    res.locals.requestId = requestId;
    next();
  });
  app.use(
    "/api",
    auditDenials(env, () => undefined),
    authenticate(env),
    createPlatformRouter(env),
  );
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No address");
  return fetch("http://127.0.0.1:" + address.port + "/api" + path, {
    method,
    headers: { Authorization: "Bearer fixture-token" },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  fixture.profile = { role: "USER", status: "ACTIVE" };
  fixture.files = [];
  fixture.audit.mockResolvedValue({ error: null });
  fixture.sentiment.mockResolvedValue({ error: null });
  fixture.deleteUser.mockResolvedValue({ error: null });
});
afterEach(() => {
  server?.close();
  server = undefined;
});

describe("account deletion", () => {
  it("removes the owner's files before the account", async () => {
    fixture.files = [{ name: "a.pdf" }];
    fixture.removeFiles.mockImplementation(async () => {
      expect(fixture.deleteUser).not.toHaveBeenCalled();
      fixture.files = [];
      return { data: [{}], error: null };
    });
    expect((await call("DELETE", "/me")).status).toBe(204);
    expect(fixture.removeFiles).toHaveBeenCalledWith([userId + "/a.pdf"]);
    expect(fixture.deleteUser).toHaveBeenCalledWith(userId);
  });

  it("keeps the account when its files cannot be removed", async () => {
    fixture.files = [{ name: "a.pdf" }];
    fixture.removeFiles.mockResolvedValue({ data: null, error: {} });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await call("DELETE", "/me")).status).toBe(500);
    expect(fixture.deleteUser).not.toHaveBeenCalled();
  });
});

describe("access denials", () => {
  it.each([
    [{ role: "STAFF", status: "ACTIVE" }],
    [{ role: "ADMIN", status: "SUSPENDED" }],
  ])("audits a refused request from %o", async (profile) => {
    fixture.profile = profile;
    const response = await call("POST", "/admin/staff/invitations?email=x");
    expect(response.status).toBe(403);
    await vi.waitFor(() =>
      expect(fixture.audit).toHaveBeenCalledWith(
        expect.objectContaining({
          actor_id: userId,
          action: "ACCESS_DENIED",
          detail: "POST /admin/staff/invitations",
          success: false,
        }),
      ),
    );
  });
});

describe("inferred sentiment", () => {
  const turn = {
    requestId,
    ownerId: userId,
    conversationId,
    previousQuestion: "What is the fee?",
    previousAnswer: {
      id: answerId,
      conversationId,
      author: "ASSISTANT" as const,
      text: "An answer",
      citations: [],
      feedback: null,
      createdAt: "2026-12-30T12:30:00Z",
    },
    text: "I asked about the fee, not the syllabus",
  };

  it.each([
    [{ label: "NEGATIVE", confidence: 0.9 }, "NEGATIVE"],
    [{ label: "NEGATIVE", confidence: 0.2 }, "UNKNOWN"],
  ])("stores %o as %s", async (evaluated, label) => {
    const generate = vi
      .fn()
      .mockResolvedValue({ text: JSON.stringify(evaluated) });
    createSentimentRecorder(env, { generate }, () => undefined)(turn);
    await vi.waitFor(() =>
      expect(fixture.sentiment).toHaveBeenCalledWith(
        expect.objectContaining({
          message_id: answerId,
          label,
          confidence: evaluated.confidence,
        }),
        expect.anything(),
      ),
    );
  });
});

describe("usage by question and stage", () => {
  const totals = (totalTokens: number | null) => ({
    inputTokens: totalTokens,
    outputTokens: totalTokens === null ? null : 0,
    totalTokens,
    estimatedCostUsd: totalTokens === null ? null : 0.001,
    calls: 1,
    missingUsageCalls: totalTokens === null ? 1 : 0,
  });

  it("combines repeated stages without turning unknown into zero", () => {
    const [known, unknown] = combineStages([
      { messageId: questionId, stage: "A", usage: totals(5) },
      { messageId: null, stage: "A", usage: totals(null) },
      { messageId: null, stage: "B", usage: totals(null) },
    ]);
    expect(known?.usage).toMatchObject({
      totalTokens: 5,
      calls: 2,
      missingUsageCalls: 1,
    });
    expect(unknown?.usage.totalTokens).toBeNull();
  });

  it("shows the question's stages under its answer", () => {
    const base = {
      conversationId,
      citations: [],
      feedback: null,
      createdAt: "2026-12-30T12:30:00Z",
    };
    const html = renderToStaticMarkup(
      createElement(MessageList, {
        messages: [
          { ...base, id: questionId, author: "USER", text: "Q" },
          { ...base, id: answerId, author: "ASSISTANT", text: "A" },
        ],
        usage: {
          conversation: totals(12),
          queries: [{ messageId: questionId, usage: totals(7) }],
          stages: [
            { messageId: questionId, stage: "GROUND_ANSWER", usage: totals(7) },
            { messageId: null, stage: "EXTRACT_PROFILE", usage: totals(5) },
          ],
        },
        pendingText: "",
        onShowSources: () => undefined,
        onRate: async () => undefined,
      }),
    );
    expect(html).toContain("This answer: 7 tokens");
    expect(html).toContain("Ground answer");
    expect(html).not.toContain("Extract profile");
  });
});

it("explains an expired email link on the sign-in screen", () => {
  const html = renderToStaticMarkup(
    createElement(AuthScreen, {
      client: null,
      loading: false,
      startupError: "",
      linkError: "That email link is invalid or has expired.",
      retry: () => undefined,
    }),
  );
  expect(html).toContain("That email link is invalid or has expired.");
});

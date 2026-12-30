import { randomUUID } from "node:crypto";
import express from "express";
import { describe, expect, it, vi } from "vitest";
import type { Environment } from "../apps/api/src/config/env.js";
import {
  createConversationRepository,
  recentMessageLimit,
} from "../apps/api/src/modules/conversations/repository.js";
import { createConversationRouter } from "../apps/api/src/modules/conversations/router.js";
import type {
  ConversationAnswer,
  ConversationMessage,
} from "../apps/api/src/modules/conversations/orchestrator.js";

const actorId = "c75d0229-cfd4-4bae-af30-d77d25a241b2";
const roomId = "082a3f89-96e9-4182-811c-aee43db38e61";
const foreignRoom = "ef1021d7-cb76-4498-9c00-9106ad312b98";
const savedAt = "2026-12-30T10:00:00.000000+00:00";
const env = {
  HOST: "localhost",
  PORT: 3000,
  QDRANT_COLLECTION: "fixture",
} satisfies Environment;

async function withRouter(
  run: (
    baseUrl: string,
    store: ReturnType<typeof createConversationRepository>,
  ) => Promise<void>,
) {
  const stored: ConversationMessage[] = [];
  const room = {
    id: roomId,
    title: "New conversation",
    createdAt: savedAt,
    updatedAt: savedAt,
  };
  const store = {
    list: async () => [room],
    create: async (title?: string) => ({ ...room, title: title ?? room.title }),
    history: async (conversationId: string) =>
      conversationId === roomId ? stored : null,
    context: async (conversationId: string) =>
      conversationId === roomId
        ? { summary: null, recentMessages: stored }
        : null,
    append: vi.fn(
      async (
        conversationId: string,
        text: string,
        answer: ConversationAnswer | null,
      ) => {
        expect(answer).toBeNull();
        const message: ConversationMessage = {
          id: randomUUID(),
          conversationId,
          author: "USER",
          text,
          citations: [],
          createdAt: savedAt,
        };
        stored.push(message);
        return [message];
      },
    ),
  };
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    res.locals.requestId = randomUUID();
    if (req.get("Authorization") === "Bearer fixture") {
      res.locals.actor = { id: actorId, accessToken: "fixture" };
    }
    next();
  });
  app.use(
    "/api/conversations",
    createConversationRouter(env, { repository: () => store }),
  );
  const server = await new Promise<ReturnType<typeof app.listen>>(
    (resolve, reject) => {
      const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
      instance.on("error", reject);
    },
  );
  try {
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Could not start the server");
    await run("http://127.0.0.1:" + address.port + "/api/conversations", store);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

const headers = {
  Authorization: "Bearer fixture",
  "Content-Type": "application/json",
};
function post(url: string, body: object) {
  return fetch(url, { method: "POST", body: JSON.stringify(body), headers });
}

describe("Stage 1 conversation routes", () => {
  it("creates conversations and returns the saved user-only turn as a message array", async () => {
    await withRouter(async (baseUrl) => {
      const creation = await post(baseUrl, { title: "Study plan" });
      expect(creation.status).toBe(201);
      expect(await creation.json()).toMatchObject({
        id: roomId,
        title: "Study plan",
      });
      expect((await fetch(baseUrl, { headers })).status).toBe(200);

      const messagesUrl = baseUrl + "/" + roomId + "/messages";
      const turn = await post(messagesUrl, {
        text: " Which courses cover data science? ",
      });
      expect(turn.status).toBe(201);
      const messages: unknown = await turn.json();
      expect(messages).toEqual([
        expect.objectContaining({
          conversationId: roomId,
          author: "USER",
          text: "Which courses cover data science?",
          citations: [],
        }),
      ]);
      const history = await fetch(messagesUrl, { headers });
      expect(await history.json()).toEqual(messages);
    });
  });

  it("rejects unauthenticated, invalid, and inaccessible turns without a write", async () => {
    await withRouter(async (baseUrl, store) => {
      expect((await fetch(baseUrl)).status).toBe(401);
      expect(
        (await post(baseUrl + "/invalid/messages", { text: "hello" })).status,
      ).toBe(400);
      expect(
        (await post(baseUrl + "/" + roomId + "/messages", { text: " " }))
          .status,
      ).toBe(400);
      const inaccessible = baseUrl + "/" + foreignRoom + "/messages";
      expect((await post(inaccessible, { text: "hello" })).status).toBe(404);
      expect((await fetch(inaccessible, { headers })).status).toBe(404);
      expect(store.append).not.toHaveBeenCalled();
    });
  });
});

it("requests only the actor's conversation and restores recent context order under its budget", async () => {
  const scopedCalls: URL[] = [];
  const request = vi.fn(
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      scopedCalls.push(url);
      expect(new Headers(init?.headers).get("Authorization")).toBe(
        "Bearer fixture",
      );
      expect(url.searchParams.get("owner_id")).toBe("eq." + actorId);
      const body = url.pathname.endsWith("/conversations")
        ? [{ id: roomId, summary: "short summary" }]
        : [
            {
              id: randomUUID(),
              conversation_id: roomId,
              author: "USER",
              body: "later",
              citations: [],
              created_at: savedAt,
            },
            {
              id: randomUUID(),
              conversation_id: roomId,
              author: "ASSISTANT",
              body: "a".repeat(20000),
              citations: [],
              created_at: savedAt,
            },
            {
              id: randomUUID(),
              conversation_id: roomId,
              author: "USER",
              body: "oldest",
              citations: [],
              created_at: savedAt,
            },
          ];
      return Response.json(body);
    },
  );
  vi.stubGlobal("fetch", request);
  try {
    const repository = createConversationRepository(
      {
        ...env,
        SUPABASE_URL: "https://fixture.invalid",
        SUPABASE_PUBLISHABLE_KEY: "fixture",
      },
      { id: actorId, accessToken: "fixture" },
    );
    const context = await repository.context(roomId);
    expect(scopedCalls[0]?.searchParams.get("id")).toBe("eq." + roomId);
    expect(scopedCalls[1]?.searchParams.get("conversation_id")).toBe(
      "eq." + roomId,
    );
    expect(scopedCalls[1]?.searchParams.get("limit")).toBe(
      String(recentMessageLimit),
    );
    expect(scopedCalls[1]?.searchParams.get("order")).toBe(
      "created_at.desc,id.desc",
    );
    expect(context?.recentMessages.map(({ author }) => author)).toEqual([
      "ASSISTANT",
      "USER",
    ]);
    expect(context?.recentMessages.at(-1)?.text).toBe("later");
    expect(
      context?.recentMessages.reduce(
        (length, entry) => length + entry.text.length,
        context.summary?.length ?? 0,
      ),
    ).toBe(16000);
  } finally {
    vi.unstubAllGlobals();
  }
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { createChatApi } from "../apps/web/src/lib/chat-api";

const threadId = "00000000-0000-4000-8000-000000000012";
const messageId = "00000000-0000-4000-8000-000000000013";

afterEach(() => vi.unstubAllGlobals());

describe("chat API", () => {
  it("posts a validated turn to the selected thread using the active session", async () => {
    const output = [
      {
        id: messageId,
        conversationId: threadId,
        author: "USER",
        text: "Hello",
        citations: [],
        feedback: null,
        createdAt: "2026-12-30T12:30:00Z",
      },
    ];
    const fetch = vi.fn().mockResolvedValue(Response.json(output));
    vi.stubGlobal("fetch", fetch);
    await expect(
      createChatApi("fixture-token").send(threadId, " Hello "),
    ).resolves.toEqual(output);
    expect(fetch).toHaveBeenCalledWith(
      "/api/conversations/" + threadId + "/messages",
      expect.objectContaining({
        method: "POST",
        body: '{"text":"Hello"}',
        headers: {
          Authorization: "Bearer fixture-token",
          "Content-Type": "application/json",
        },
      }),
    );
  });

  it("does not treat malformed history as an empty history", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ unexpected: [] })),
    );
    await expect(
      createChatApi("fixture-token").conversations(),
    ).rejects.toThrow("unexpected response");
  });

  it("keeps the API's safely formatted error visible to the user", async () => {
    const failure = {
      error: {
        code: "NOT_FOUND",
        message: "Conversation not found.",
        requestId: messageId,
      },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json(failure, { status: 404 })),
    );
    await expect(
      createChatApi("fixture-token").messages(threadId),
    ).rejects.toThrow("Conversation not found.");
  });
});

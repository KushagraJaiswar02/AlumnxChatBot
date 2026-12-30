import {
  apiError,
  conversation,
  createConversation,
  message,
  sendMessage,
} from "@alumnx/shared";

export type Conversation = ReturnType<typeof conversation.parse>;
export type ChatMessage = ReturnType<typeof message.parse>;

type Decoder<T> = {
  safeParse(data: unknown): { success: true; data: T } | { success: false };
};

async function request<T>(
  path: string,
  accessToken: string,
  schema: Decoder<T>,
  options: { signal?: AbortSignal; body?: unknown } = {},
): Promise<T> {
  const response = await fetch(path, {
    method: options.body === undefined ? "GET" : "POST",
    signal: options.signal,
    headers: {
      Authorization: "Bearer " + accessToken,
      ...(options.body === undefined
        ? {}
        : { "Content-Type": "application/json" }),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const body: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const failure = apiError.safeParse(body);
    throw new Error(
      failure.success
        ? failure.data.error.message
        : "The workspace could not complete this request.",
    );
  }

  const result = schema.safeParse(body);
  if (!result.success)
    throw new Error("The workspace returned an unexpected response.");
  return result.data;
}

export function createChatApi(accessToken: string) {
  return {
    conversations(signal?: AbortSignal) {
      return request("/api/conversations", accessToken, conversation.array(), {
        signal,
      });
    },
    newConversation(title?: string) {
      const body = createConversation.parse({ title });
      return request("/api/conversations", accessToken, conversation, { body });
    },
    messages(conversationId: string, signal?: AbortSignal) {
      const path =
        "/api/conversations/" +
        encodeURIComponent(conversationId) +
        "/messages";
      return request(path, accessToken, message.array(), { signal });
    },
    send(conversationId: string, text: string) {
      const path =
        "/api/conversations/" +
        encodeURIComponent(conversationId) +
        "/messages";
      const body = sendMessage.parse({ text });
      return request(path, accessToken, message.array(), { body });
    },
  };
}

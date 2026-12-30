import {
  apiError,
  conversation,
  conversationUsage,
  createConversation,
  findJobs,
  job,
  jobPreferences,
  jobSearch,
  message,
  profile,
  resume,
  sendMessage,
  submitFeedback,
} from "@alumnx/shared";

export type Conversation = ReturnType<typeof conversation.parse>;
export type ChatMessage = ReturnType<typeof message.parse>;
export type Citation = ChatMessage["citations"][number];
export type FeedbackRating = ReturnType<typeof submitFeedback.parse>["rating"];
export type Profile = ReturnType<typeof profile.parse>;
export type Resume = ReturnType<typeof resume.parse>;
export type Job = ReturnType<typeof job.parse>;
export type JobSearch = ReturnType<typeof jobSearch.parse>;
export type JobPreferences = ReturnType<typeof jobPreferences.parse>;
export type ConversationUsage = ReturnType<typeof conversationUsage.parse>;
export type ChatApi = ReturnType<typeof createChatApi>;

type Decoder<T> = {
  safeParse(data: unknown): { success: true; data: T } | { success: false };
};

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  signal?: AbortSignal;
  body?: unknown;
};

// Deletions return an empty response.
const noContent: Decoder<undefined> = {
  safeParse: () => ({ success: true, data: undefined }),
};

export function readableError(error: unknown) {
  return error instanceof Error
    ? error.message
    : "The request failed. Try again.";
}

export async function request<T>(
  path: string,
  accessToken: string,
  schema: Decoder<T>,
  { method, signal, body }: RequestOptions = {},
): Promise<T> {
  const isJson = body !== undefined && !(body instanceof FormData);
  const response = await fetch(path, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    signal,
    headers: {
      Authorization: "Bearer " + accessToken,
      ...(isJson ? { "Content-Type": "application/json" } : {}),
    },
    body: isJson ? JSON.stringify(body) : (body as FormData | undefined),
  });
  const payload: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const failure = apiError.safeParse(payload);
    throw new Error(
      failure.success
        ? failure.data.error.message
        : "The workspace could not complete this request.",
    );
  }

  const result = schema.safeParse(payload);
  if (!result.success)
    throw new Error("The workspace returned an unexpected response.");
  return result.data;
}

function conversationPath(conversationId: string, resource: string) {
  return (
    "/api/conversations/" + encodeURIComponent(conversationId) + "/" + resource
  );
}

export function createChatApi(accessToken: string) {
  return {
    me(signal?: AbortSignal) {
      return request("/api/me", accessToken, profile, { signal });
    },
    conversations(signal?: AbortSignal) {
      return request("/api/conversations", accessToken, conversation.array(), {
        signal,
      });
    },
    newConversation(title?: string) {
      const body = createConversation.parse({ title });
      return request("/api/conversations", accessToken, conversation, { body });
    },
    deleteConversation(conversationId: string) {
      const path = "/api/conversations/" + encodeURIComponent(conversationId);
      return request(path, accessToken, noContent, { method: "DELETE" });
    },
    deleteAccount() {
      return request("/api/me", accessToken, noContent, { method: "DELETE" });
    },
    messages(conversationId: string, signal?: AbortSignal) {
      const path = conversationPath(conversationId, "messages");
      return request(path, accessToken, message.array(), { signal });
    },
    send(conversationId: string, text: string, jobIds: string[] = []) {
      const path = conversationPath(conversationId, "messages");
      const body = sendMessage.parse(
        jobIds.length ? { text, jobIds } : { text },
      );
      return request(path, accessToken, message.array(), { body });
    },
    usage(conversationId: string, signal?: AbortSignal) {
      const path = conversationPath(conversationId, "usage");
      return request(path, accessToken, conversationUsage, { signal });
    },
    rate(messageId: string, rating: FeedbackRating) {
      const path =
        "/api/messages/" + encodeURIComponent(messageId) + "/feedback";
      const body = submitFeedback.parse({ rating });
      return request(path, accessToken, submitFeedback, {
        method: "PUT",
        body,
      });
    },
    resumes(signal?: AbortSignal) {
      return request("/api/resumes", accessToken, resume.array(), { signal });
    },
    deleteResume(resumeId: string) {
      const path = "/api/resumes/" + encodeURIComponent(resumeId);
      return request(path, accessToken, noContent, { method: "DELETE" });
    },
    uploadResume(conversationId: string, file: File) {
      const body = new FormData();
      body.append("file", file);
      const path = conversationPath(conversationId, "resumes");
      return request(path, accessToken, resume, { body });
    },
    jobSearches(conversationId: string, signal?: AbortSignal) {
      const path = conversationPath(conversationId, "job-searches");
      return request(path, accessToken, jobSearch.array(), { signal });
    },
    findJobs(
      conversationId: string,
      resumeId: string,
      preferences?: JobPreferences,
    ) {
      const path = conversationPath(conversationId, "job-searches");
      const body = findJobs.parse({ resumeId, preferences });
      return request(path, accessToken, jobSearch, { body });
    },
  };
}

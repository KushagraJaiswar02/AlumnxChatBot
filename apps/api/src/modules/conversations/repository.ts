import {
  conversation,
  conversationUsage,
  feedbackRating,
  id,
  message,
  questionCategory,
} from "@alumnx/shared";
import { z } from "zod";
import {
  createAdminSupabase,
  createRequestSupabase,
} from "../../config/clients.js";
import type { Environment } from "../../config/env.js";
import type {
  ConversationAnswer,
  ConversationContext,
  ConversationMessage,
} from "./orchestrator.js";

export const conversationActor = z.object({
  id,
  accessToken: z.string().min(1),
});

type ConversationActor = z.infer<typeof conversationActor>;

const conversationColumns = "id,title,created_at,updated_at";
const messageColumns =
  "id,conversation_id,author,body,citations,created_at,feedback(rating)";
// PostgREST returns embedded rows as a list. New turns have no embedded feedback.
const savedFeedback = z.array(z.object({ rating: feedbackRating })).default([]);
const pageSize = 200;
export const recentMessageLimit = 12;
const contextCharacterLimit = 16000;

function toConversation(row: {
  id: unknown;
  title: unknown;
  created_at: unknown;
  updated_at: unknown;
}) {
  return conversation.parse({
    id: row.id,
    title: row.title,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

function toMessage(row: {
  id: unknown;
  conversation_id: unknown;
  author: unknown;
  body: unknown;
  citations: unknown;
  created_at: unknown;
  feedback?: unknown;
}) {
  return message.parse({
    id: row.id,
    conversationId: row.conversation_id,
    author: row.author,
    text: row.body,
    citations: row.citations,
    feedback: savedFeedback.parse(row.feedback)[0]?.rating ?? null,
    createdAt: row.created_at,
  });
}

export function createConversationRepository(
  env: Environment,
  actor: ConversationActor,
) {
  const read = createRequestSupabase(env, actor.accessToken);

  async function findOwned(conversationId: string) {
    const { data, error } = await read
      .from("conversations")
      .select("id,summary")
      .eq("id", conversationId)
      .eq("owner_id", actor.id)
      .maybeSingle();
    if (error) throw new Error("Could not load the conversation.");
    return data;
  }

  function ownedMessages(conversationId: string) {
    return read
      .from("messages")
      .select(messageColumns)
      .eq("conversation_id", conversationId)
      .eq("owner_id", actor.id);
  }

  return {
    async list() {
      const conversations: z.infer<typeof conversation>[] = [];
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await read
          .from("conversations")
          .select(conversationColumns)
          .eq("owner_id", actor.id)
          .order("updated_at", { ascending: false })
          .order("id")
          .range(offset, offset + pageSize - 1);
        if (error) throw new Error("Could not load conversations.");
        conversations.push(...data.map(toConversation));
        if (data.length < pageSize) return conversations;
      }
    },

    async create(title?: string) {
      const { data, error } = await createAdminSupabase(env)
        .from("conversations")
        .insert({ owner_id: actor.id, title: title ?? "New conversation" })
        .select(conversationColumns)
        .single();
      if (error) throw new Error("Could not create the conversation.");
      return toConversation(data);
    },

    async history(
      conversationId: string,
    ): Promise<ConversationMessage[] | null> {
      if (!(await findOwned(conversationId))) return null;

      const messages: ConversationMessage[] = [];
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await ownedMessages(conversationId)
          .order("created_at")
          .order("id")
          .range(offset, offset + pageSize - 1);
        if (error) throw new Error("Could not load conversation history.");
        messages.push(...data.map(toMessage));
        if (data.length < pageSize) return messages;
      }
    },

    async context(conversationId: string): Promise<ConversationContext | null> {
      const owned = await findOwned(conversationId);
      if (!owned) return null;

      const { data, error } = await ownedMessages(conversationId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(recentMessageLimit);
      if (error) throw new Error("Could not load conversation context.");

      const summary =
        z.string().nullable().parse(owned.summary)?.slice(0, 4000) ?? null;
      let remaining = contextCharacterLimit - (summary?.length ?? 0);
      const recentMessages: ConversationMessage[] = [];
      for (const row of data) {
        if (remaining <= 0) break;
        const saved = toMessage(row);
        const text = saved.text.slice(0, remaining);
        recentMessages.unshift({ ...saved, text, citations: [] });
        remaining -= text.length;
      }
      return { summary, recentMessages };
    },

    // Messages, job searches, ratings and attachments go with it. Resumes stay in the library.
    async remove(conversationId: string) {
      const { data, error } = await createAdminSupabase(env)
        .from("conversations")
        .delete()
        .eq("id", conversationId)
        .eq("owner_id", actor.id)
        .select("id");
      if (error) throw new Error("Could not delete the conversation.");
      return data.length > 0;
    },

    async ownsJobs(jobIds: string[]) {
      const { data, error } = await read
        .from("job_results")
        .select("id")
        .eq("owner_id", actor.id)
        .in("id", jobIds);
      if (error) throw new Error("Could not load the selected jobs.");
      return data.length === jobIds.length;
    },

    async usage(conversationId: string) {
      if (!(await findOwned(conversationId))) return null;
      const { data, error } = await createAdminSupabase(env).rpc(
        "read_conversation_usage",
        { owner: actor.id, conversation: conversationId },
      );
      if (error) throw new Error("Could not load usage for this conversation.");
      return conversationUsage.parse(data);
    },

    async append(
      conversationId: string,
      text: string,
      answer: ConversationAnswer | null,
      options: {
        requestId: string;
        category: z.infer<typeof questionCategory>;
        jobIds: string[];
      },
    ) {
      const { data, error } = await createAdminSupabase(env).rpc(
        "append_conversation_turn",
        {
          owner: actor.id,
          conversation: conversationId,
          user_body: text,
          turn_request_id: options.requestId,
          user_intent: options.category,
          job_ids: options.jobIds,
          assistant_body: answer?.text ?? null,
          assistant_citations: answer?.citations ?? [],
        },
      );
      if (error) throw new Error("Could not save the conversation turn.");
      const rows = z
        .array(
          z.object({
            id: z.unknown(),
            conversation_id: z.unknown(),
            author: z.unknown(),
            body: z.unknown(),
            citations: z.unknown(),
            created_at: z.unknown(),
          }),
        )
        .parse(data);
      return rows.length ? rows.map(toMessage) : null;
    },
  };
}

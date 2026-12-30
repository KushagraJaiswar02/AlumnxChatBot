import { citation, message, sendMessage } from "@alumnx/shared";
import { z } from "zod";

export type ConversationMessage = z.infer<typeof message>;
export type ConversationInput = z.infer<typeof sendMessage>;

export interface ConversationContext {
  summary: string | null;
  recentMessages: ConversationMessage[];
}

const answerSchema = z.strictObject({
  text: z.string().trim().min(1).max(16000),
  citations: z.array(citation).max(20),
});

export type ConversationAnswer = z.infer<typeof answerSchema>;
export type QueryRoute = "KNOWLEDGE" | "JOB_CONTEXT";

export interface ConversationOrchestrator {
  answer(input: {
    actorId: string;
    conversationId: string;
    requestId: string;
    route: QueryRoute;
    message: ConversationInput;
    context: ConversationContext;
  }): Promise<ConversationAnswer | null>;
}

export async function generateConversationAnswer(
  orchestrator: ConversationOrchestrator,
  input: Omit<Parameters<ConversationOrchestrator["answer"]>[0], "route">,
) {
  const route = input.message.jobIds?.length ? "JOB_CONTEXT" : "KNOWLEDGE";
  const answer = await orchestrator.answer({ ...input, route });
  return answer === null ? null : answerSchema.parse(answer);
}

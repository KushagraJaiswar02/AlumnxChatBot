import {
  citation,
  message,
  questionCategory,
  sendMessage,
} from "@alumnx/shared";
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

export type QuestionCategory = z.infer<typeof questionCategory>;

const categoryPatterns: [QuestionCategory, RegExp][] = [
  [
    "ADMISSIONS",
    /\b(admissions?|enrol\w*|fees?|pricing|eligib\w+|apply for the)\b/i,
  ],
  ["RESUME", /\b(resumes?|résumés?|cv)\b/i],
  ["JOB_SEARCH", /\b(jobs?|openings?|salary|compensation|roles? fit)\b/i],
  ["CAREER", /\b(interviews?|careers?|prepar\w+|skill gaps?|roadmap)\b/i],
  [
    "COMPANY",
    /\b(alumnx|labs|programs?|cohorts?|courses?|accelerator|mentorship|founder|vijender|talent hunt|curriculum)\b/i,
  ],
];

export function classifyQuestion(
  text: string,
  hasJobs: boolean,
): QuestionCategory {
  const match = categoryPatterns.find(([, pattern]) => pattern.test(text));
  return match?.[0] ?? (hasJobs ? "JOB_SEARCH" : "OTHER");
}

function chooseRoute(category: QuestionCategory, hasJobs: boolean): QueryRoute {
  if (category === "RESUME" || category === "JOB_SEARCH") return "JOB_CONTEXT";
  if (category === "COMPANY" || category === "ADMISSIONS") return "KNOWLEDGE";
  return hasJobs ? "JOB_CONTEXT" : "KNOWLEDGE";
}

const greeting =
  /^\s*(hi|hello|hey|good (morning|afternoon|evening)|thanks|thank you)[\s!.,]*$/i;

export function createOrchestrator(
  knowledge: ConversationOrchestrator,
  career: ConversationOrchestrator,
): ConversationOrchestrator {
  return {
    async answer(input) {
      if (greeting.test(input.message.text))
        return {
          text: "Hello! Ask me about Alumnx AI Labs and its programs, or attach a resume to find matching jobs.",
          citations: [],
        };
      if (input.route === "JOB_CONTEXT") {
        const advice = await career.answer(input);
        if (advice) return advice;
      }
      return knowledge.answer({ ...input, route: "KNOWLEDGE" });
    },
  };
}

export async function generateConversationAnswer(
  orchestrator: ConversationOrchestrator,
  input: Omit<Parameters<ConversationOrchestrator["answer"]>[0], "route">,
) {
  const hasJobs = !!input.message.jobIds?.length;
  const route = chooseRoute(
    classifyQuestion(input.message.text, hasJobs),
    hasJobs,
  );
  const answer = await orchestrator.answer({ ...input, route });
  return answer === null ? null : answerSchema.parse(answer);
}

import { createConversation, id, sendMessage } from "@alumnx/shared";
import { Router, type Response } from "express";
import type { Environment } from "../../config/env.js";
import { RequestError } from "../../lib/http.js";
import { createRateLimit } from "../../middleware/rate-limit.js";
import {
  classifyQuestion,
  generateConversationAnswer,
  type ConversationAnswer,
  type ConversationMessage,
  type ConversationOrchestrator,
} from "./orchestrator.js";
import {
  conversationActor,
  createConversationRepository,
} from "./repository.js";

function localError(
  res: Response,
  status: number,
  code: string,
  message: string,
) {
  res
    .status(status)
    .json({ error: { code, message, requestId: res.locals.requestId } });
}

export interface FollowUp {
  requestId: string;
  ownerId: string;
  conversationId: string;
  previousQuestion: string | null;
  previousAnswer: ConversationMessage;
  text: string;
}

export function createConversationRouter(
  env: Environment,
  {
    repository = createConversationRepository,
    orchestrator,
    onFollowUp,
  }: {
    repository?: typeof createConversationRepository;
    orchestrator?: ConversationOrchestrator;
    onFollowUp?: (turn: FollowUp) => void;
  } = {},
) {
  const router = Router();

  router.use((_req, res, next) => {
    if (!conversationActor.safeParse(res.locals.actor).success) {
      localError(res, 401, "UNAUTHENTICATED", "Sign in to use conversations.");
      return;
    }
    next();
  });

  function forActor(res: Response) {
    return repository(env, conversationActor.parse(res.locals.actor));
  }

  router.get("/", async (_req, res) => {
    res.json(await forActor(res).list());
  });

  router.post("/", async (req, res) => {
    const body = createConversation.safeParse(
      req.body === undefined ? {} : req.body,
    );
    if (!body.success) {
      localError(
        res,
        400,
        "INVALID_INPUT",
        "The conversation title is invalid.",
      );
      return;
    }
    res.status(201).json(await forActor(res).create(body.data.title));
  });

  router.get("/:id/messages", async (req, res) => {
    const conversationId = id.safeParse(req.params.id);
    if (!conversationId.success) {
      localError(res, 400, "INVALID_INPUT", "The conversation ID is invalid.");
      return;
    }
    const messages = await forActor(res).history(conversationId.data);
    if (!messages) {
      localError(res, 404, "NOT_FOUND", "Conversation not found.");
      return;
    }
    res.json(messages);
  });

  router.get("/:id/usage", async (req, res) => {
    const conversationId = id.safeParse(req.params.id);
    if (!conversationId.success) {
      localError(res, 400, "INVALID_INPUT", "The conversation ID is invalid.");
      return;
    }
    const usage = await forActor(res).usage(conversationId.data);
    if (!usage) {
      localError(res, 404, "NOT_FOUND", "Conversation not found.");
      return;
    }
    res.json(usage);
  });

  router.delete("/:id", async (req, res) => {
    const conversationId = id.safeParse(req.params.id);
    if (!conversationId.success) {
      localError(res, 400, "INVALID_INPUT", "The conversation ID is invalid.");
      return;
    }
    if (!(await forActor(res).remove(conversationId.data))) {
      localError(res, 404, "NOT_FOUND", "Conversation not found.");
      return;
    }
    res.status(204).end();
  });

  const limitMessages = createRateLimit({
    limit: 20,
    windowMs: 60_000,
    key: (_req, res) => conversationActor.parse(res.locals.actor).id,
  });

  router.post("/:id/messages", limitMessages, async (req, res) => {
    const conversationId = id.safeParse(req.params.id);
    const body = sendMessage.safeParse(req.body);
    if (!conversationId.success || !body.success) {
      localError(
        res,
        400,
        "INVALID_INPUT",
        "The conversation ID or message is invalid.",
      );
      return;
    }
    if (body.data.jobIds?.length && !orchestrator) {
      localError(
        res,
        400,
        "INVALID_INPUT",
        "Job attachments are not available yet.",
      );
      return;
    }

    const store = forActor(res);
    const context = await store.context(conversationId.data);
    if (!context) {
      localError(res, 404, "NOT_FOUND", "Conversation not found.");
      return;
    }

    const jobIds = [...new Set(body.data.jobIds)];
    if (jobIds.length && !(await store.ownsJobs(jobIds))) {
      localError(res, 404, "NOT_FOUND", "A selected job was not found.");
      return;
    }

    const requestId = id.parse(res.locals.requestId);
    const ownerId = conversationActor.parse(res.locals.actor).id;
    let answer: ConversationAnswer | null = null;
    if (orchestrator) {
      try {
        answer = await generateConversationAnswer(orchestrator, {
          actorId: ownerId,
          conversationId: conversationId.data,
          requestId,
          message: body.data,
          context,
        });
      } catch (error) {
        throw new RequestError(
          503,
          "ANSWER_UNAVAILABLE",
          "The assistant couldn't answer right now. Your message wasn't sent, so you can try again.",
          error,
        );
      }
    }
    const messages = await store.append(
      conversationId.data,
      body.data.text,
      answer,
      {
        requestId,
        category: classifyQuestion(body.data.text, jobIds.length > 0),
        jobIds,
      },
    );
    if (!messages) {
      localError(res, 404, "NOT_FOUND", "Conversation not found.");
      return;
    }
    res.status(201).json(messages);

    const previousAnswer = context.recentMessages.findLast(
      ({ author }) => author === "ASSISTANT",
    );
    if (previousAnswer && !previousAnswer.feedback)
      onFollowUp?.({
        requestId,
        ownerId,
        conversationId: conversationId.data,
        previousQuestion:
          context.recentMessages.findLast(({ author }) => author === "USER")
            ?.text ?? null,
        previousAnswer,
        text: body.data.text,
      });
  });

  return router;
}

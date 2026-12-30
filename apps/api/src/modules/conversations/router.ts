import { createConversation, id, sendMessage } from "@alumnx/shared";
import { Router, type Response } from "express";
import type { Environment } from "../../config/env.js";
import {
  generateConversationAnswer,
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

export function createConversationRouter(
  env: Environment,
  {
    repository = createConversationRepository,
    orchestrator,
  }: {
    repository?: typeof createConversationRepository;
    orchestrator?: ConversationOrchestrator;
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

  router.post("/:id/messages", async (req, res) => {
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

    const answer = orchestrator
      ? await generateConversationAnswer(orchestrator, {
          actorId: conversationActor.parse(res.locals.actor).id,
          conversationId: conversationId.data,
          requestId: id.parse(res.locals.requestId),
          message: body.data,
          context,
        })
      : null;
    const messages = await store.append(
      conversationId.data,
      body.data.text,
      answer,
    );
    if (!messages) {
      localError(res, 404, "NOT_FOUND", "Conversation not found.");
      return;
    }
    res.status(201).json(messages);
  });

  return router;
}

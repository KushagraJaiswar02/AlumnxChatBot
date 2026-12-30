import { randomUUID } from "node:crypto";
import { id, resume } from "@alumnx/shared";
import { Router } from "express";
import multer from "multer";
import {
  createAdminSupabase,
  createRequestSupabase,
} from "../../config/clients.js";
import type { Environment } from "../../config/env.js";
import {
  currentActor,
  notFound,
  parseInput,
  RequestError,
} from "../../lib/http.js";
import { createRateLimit } from "../../middleware/rate-limit.js";
import {
  GeminiRequestError,
  type MeteredGemini,
} from "../analytics/metered-gemini.js";
import {
  extractResumeProfile,
  maxResumeBytes,
  validateResumeUpload,
} from "./document.js";
import { resumeExtractor } from "./extract.js";
import { createProfileGenerator } from "./profile.js";

const resumeBucket = "resumes";
const columns = "id,filename,status,profile,createdAt:created_at";
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxResumeBytes, files: 1, fields: 0 },
  defParamCharset: "utf8",
}).single("file");

export function createResumeRouter(
  env: Environment,
  models: Pick<MeteredGemini, "generate">,
) {
  const router = Router();

  router.get("/resumes", async (_req, res) => {
    const actor = currentActor(res);
    const { data, error } = await createRequestSupabase(env, actor.accessToken)
      .from("resumes")
      .select(columns)
      .eq("owner_id", actor.id)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error("Could not load resumes.");
    res.json(resume.array().parse(data));
  });

  router.delete("/resumes/:id", async (req, res) => {
    const actor = currentActor(res);
    const resumeId = parseInput(id, req.params.id, "The resume ID is invalid.");
    const admin = createAdminSupabase(env);
    const { data, error } = await admin
      .from("resumes")
      .select("path:object_path")
      .eq("id", resumeId)
      .eq("owner_id", actor.id)
      .maybeSingle();
    if (error) throw new Error("Could not load the resume.");
    if (!data) throw notFound("Resume");
    // Remove the file first. If that fails, the record remains and the owner can retry.
    const file = await admin.storage.from(resumeBucket).remove([data.path]);
    if (file.error) throw new Error("Could not delete the resume file.");
    const removed = await admin
      .from("resumes")
      .delete()
      .eq("id", resumeId)
      .eq("owner_id", actor.id);
    if (removed.error) throw new Error("Could not delete the resume.");
    res.status(204).end();
  });

  router.post(
    "/conversations/:id/resumes",
    createRateLimit({
      limit: 10,
      windowMs: 10 * 60_000,
      key: (_req, res) => currentActor(res).id,
    }),
    async (req, res, next) => {
      const actor = currentActor(res);
      const conversationId = parseInput(
        id,
        req.params.id,
        "The conversation ID is invalid.",
      );
      const { data, error } = await createRequestSupabase(
        env,
        actor.accessToken,
      )
        .from("conversations")
        .select("id")
        .eq("id", conversationId)
        .eq("owner_id", actor.id)
        .maybeSingle();
      if (error) throw new Error("Could not load the conversation.");
      if (!data) throw notFound("Conversation");
      next();
    },
    (req, res, next) =>
      upload(req, res, (error: unknown) => {
        if (!error) return next();
        const oversized =
          error instanceof multer.MulterError &&
          error.code === "LIMIT_FILE_SIZE";
        next(
          oversized
            ? new RequestError(
                413,
                "FILE_TOO_LARGE",
                "Resumes can be at most 10 MiB.",
              )
            : new RequestError(
                400,
                "INVALID_UPLOAD",
                "Upload one resume in the file field.",
              ),
        );
      }),
    async (req, res) => {
      const actor = currentActor(res);
      const conversationId = id.parse(req.params.id);
      if (!req.file)
        throw new RequestError(
          400,
          "INVALID_UPLOAD",
          "Upload one resume in the file field.",
        );
      const candidate = {
        filename: req.file.originalname,
        mediaType: req.file.mimetype,
        bytes: req.file.buffer,
      };

      let document;
      try {
        document = validateResumeUpload(candidate);
      } catch (error) {
        throw new RequestError(
          400,
          "INVALID_RESUME",
          error instanceof Error ? error.message : "The resume is invalid.",
        );
      }

      const profile = await extractResumeProfile(
        candidate,
        resumeExtractor,
        createProfileGenerator(env, models, {
          requestId: res.locals.requestId,
          userId: actor.id,
          conversationId,
        }),
      ).catch((error: unknown) => {
        if (error instanceof GeminiRequestError)
          throw new RequestError(
            503,
            "ANALYSIS_UNAVAILABLE",
            "Resume analysis is unavailable right now. Your file is fine, so try again shortly.",
            error,
          );
        throw new RequestError(
          422,
          "RESUME_UNREADABLE",
          "We couldn't read this resume. Check that it contains selectable text, then try again.",
          error,
        );
      });

      const resumeId = randomUUID();
      const path = actor.id + "/" + resumeId + "." + document.format;
      const admin = createAdminSupabase(env);
      const files = admin.storage.from(resumeBucket);
      const stored = await files.upload(path, document.bytes, {
        contentType: document.mediaType,
      });
      if (stored.error) throw new Error("Could not store the resume.");

      const { data, error } = await admin
        .rpc("save_conversation_resume", {
          owner: actor.id,
          conversation: conversationId,
          target_resume: resumeId,
          stored_path: path,
          supplied_filename: document.filename,
          supplied_media_type: document.mediaType,
          supplied_size_bytes: document.bytes.byteLength,
          structured_profile: profile,
        })
        .select(columns);
      const saved = error ? undefined : resume.array().safeParse(data);
      if (!saved?.success || !saved.data[0]) {
        await files.remove([path]);
        if (error) throw new Error("Could not save the resume.");
        throw notFound("Conversation");
      }
      res.status(201).json(saved.data[0]);
    },
  );

  return router;
}

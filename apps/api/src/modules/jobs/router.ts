import { randomUUID } from "node:crypto";
import {
  findJobs,
  id,
  job,
  jobSearch,
  resumeProfile,
  timestamp,
  type jobPreferences,
} from "@alumnx/shared";
import { Router } from "express";
import { z } from "zod";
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
import { readListingPage } from "./listing-page.js";
import { connectJobsMcp } from "./mcp.js";
import {
  mergeJobs,
  normalizeJobsSearchResult,
  type NormalizedJob,
} from "./provider-results.js";
import { rankJobs } from "./ranking.js";

type Profile = z.infer<typeof resumeProfile>;
type Preferences = z.infer<typeof jobPreferences>;

const maxJobs = 20;

// Sends professional details only. Contact-like text is removed even though extraction omits it.
export function searchText(profile: Profile) {
  return [
    ["Skills", profile.skills],
    ["Experience", profile.experience],
    ["Projects", profile.projects],
    ["Education", profile.education],
    ["Qualifications", profile.qualifications],
  ]
    .flatMap(([label, values]) =>
      values?.length ? [label + ": " + [values].flat().join("; ")] : [],
    )
    .join("\n")
    .replace(/\S+@\S+|https?:\/\/\S+|\+?\d[\d\s()-]{8,}\d/g, "")
    .slice(0, 6000);
}

export async function retrieveJobs(
  env: Environment,
  profile: Profile,
  preferences: Preferences | undefined,
  connect = connectJobsMcp,
  readPage = readListingPage,
): Promise<NormalizedJob[]> {
  const resumeText = searchText(profile);
  const keyword =
    preferences?.role ?? preferences?.technologies?.[0] ?? profile.skills[0];
  const client = await connect(env);
  let groups: NormalizedJob[][];
  try {
    const observedAt = new Date().toISOString();
    const searches = await Promise.allSettled([
      ...(resumeText
        ? [
            client.search({
              name: "search_jobs_by_resume",
              arguments: { resumeText, topN: maxJobs },
            }),
          ]
        : []),
      ...(keyword
        ? [
            client.search({
              name: "search_jobs_by_keyword",
              arguments: { keyword, topN: maxJobs },
            }),
          ]
        : []),
    ]);
    groups = searches.flatMap((search) =>
      search.status === "fulfilled"
        ? [normalizeJobsSearchResult(search.value, observedAt)]
        : [],
    );
    if (searches.length && !groups.length)
      throw new Error("Alumnx Jobs search is unavailable.");
  } finally {
    await client.close().catch(() => undefined);
  }

  return Promise.all(
    mergeJobs(groups)
      .slice(0, maxJobs)
      .map(async (entry) => {
        const page = await readPage(entry.candidate.sourceUrl);
        return {
          ...entry,
          candidate: {
            ...entry.candidate,
            description: page?.description ?? null,
            company: entry.candidate.company ?? page?.company ?? null,
          },
        };
      }),
  );
}

const savedSearches = z.array(
  z.object({
    id,
    resume_id: id,
    created_at: timestamp,
    job_results: z.array(z.object({ result: job })),
  }),
);

export function createJobsRouter(env: Environment, retrieve = retrieveJobs) {
  const router = Router();

  router.get("/conversations/:id/job-searches", async (req, res) => {
    const actor = currentActor(res);
    const conversationId = parseInput(
      id,
      req.params.id,
      "The conversation ID is invalid.",
    );
    const client = createRequestSupabase(env, actor.accessToken);
    const owned = await client
      .from("conversations")
      .select("id")
      .eq("id", conversationId)
      .eq("owner_id", actor.id)
      .maybeSingle();
    if (owned.error) throw new Error("Could not load the conversation.");
    if (!owned.data) throw notFound("Conversation");
    const { data, error } = await client
      .from("job_searches")
      .select(
        "id,resume_id,created_at,job_results!job_results_search_id_owner_id_fkey(result)",
      )
      .eq("conversation_id", conversationId)
      .eq("owner_id", actor.id)
      .order("created_at", { ascending: false })
      .order("position", { referencedTable: "job_results" })
      .limit(5);
    if (error) throw new Error("Could not load job searches.");
    res.json(
      savedSearches.parse(data).map((search) =>
        jobSearch.parse({
          id: search.id,
          resumeId: search.resume_id,
          createdAt: search.created_at,
          jobs: search.job_results.map(({ result }) => result),
        }),
      ),
    );
  });

  router.post(
    "/conversations/:id/job-searches",
    createRateLimit({
      limit: 20,
      windowMs: 10 * 60_000,
      key: (_req, res) => currentActor(res).id,
    }),
    async (req, res) => {
      const actor = currentActor(res);
      const conversationId = parseInput(
        id,
        req.params.id,
        "The conversation ID is invalid.",
      );
      const { resumeId, preferences } = parseInput(
        findJobs,
        req.body,
        "Choose a resume and check your preferences.",
      );
      const { data, error } = await createRequestSupabase(
        env,
        actor.accessToken,
      )
        .from("resumes")
        .select("profile")
        .eq("id", resumeId)
        .eq("owner_id", actor.id)
        .eq("status", "READY")
        .maybeSingle();
      if (error) throw new Error("Could not load the resume.");
      if (!data) throw notFound("Resume");
      const profile = resumeProfile.parse(data.profile);

      const found = await retrieve(env, profile, preferences).catch(
        (error: unknown) => {
          throw new RequestError(
            502,
            "JOBS_UNAVAILABLE",
            "The Alumnx jobs board isn't responding. Try again shortly.",
            error,
          );
        },
      );
      const jobs = rankJobs(
        profile,
        found.map(({ candidate }) => candidate),
        preferences,
      ).map((entry) => job.parse(entry));
      const sourceKeys = new Map(
        found.map(({ sourceKey, candidate }) => [candidate.id, sourceKey]),
      );
      const searchId = randomUUID();
      const saved = await createAdminSupabase(env).rpc("save_job_search", {
        owner: actor.id,
        conversation: conversationId,
        target_resume: resumeId,
        target_search: searchId,
        search_preferences: preferences ?? {},
        results: jobs.map((result, position) => ({
          id: result.id,
          position,
          source_key: sourceKeys.get(result.id),
          source_timestamp: result.sourceTimestamp,
          result,
        })),
      });
      if (saved.error) throw new Error("Could not save the job search.");
      if (!saved.data) throw notFound("Conversation");
      res.status(201).json(
        jobSearch.parse({
          id: searchId,
          resumeId,
          createdAt: new Date().toISOString(),
          jobs,
        }),
      );
    },
  );

  return router;
}

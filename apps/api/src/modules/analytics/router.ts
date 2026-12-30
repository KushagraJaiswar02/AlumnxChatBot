import {
  analytics,
  dateFilter,
  id,
  submitFeedback,
  usageBreakdown,
  usageBreakdownQuery,
} from "@alumnx/shared";
import { Router } from "express";
import { createAdminSupabase } from "../../config/clients.js";
import type { Environment } from "../../config/env.js";
import {
  currentActor,
  notFound,
  parseInput,
  RequestError,
} from "../../lib/http.js";
import { requireRole } from "../auth/authenticate.js";

const invalidDates = "Choose a valid date range.";

export function createAnalyticsRouter(env: Environment) {
  const router = Router();
  const staffOnly = requireRole("STAFF", "ADMIN");

  router.put("/messages/:id/feedback", async (req, res) => {
    const messageId = parseInput(
      id,
      req.params.id,
      "The message ID is invalid.",
    );
    const feedback = parseInput(
      submitFeedback,
      req.body,
      "Choose Happy, Neutral or Not happy.",
    );
    const { data, error } = await createAdminSupabase(env).rpc(
      "save_feedback",
      {
        owner: currentActor(res).id,
        target_message: messageId,
        supplied_rating: feedback.rating,
      },
    );
    if (error) throw new Error("Could not save feedback.");
    if (!data) throw notFound("Response");
    res.json(feedback);
  });

  router.get("/analytics/overview", staffOnly, async (req, res) => {
    const { from, to } = parseInput(dateFilter, req.query, invalidDates);
    const { data, error } = await createAdminSupabase(env).rpc(
      "read_analytics",
      { from_date: from, to_date: to },
    );
    if (error) throw new Error("Could not load analytics.");
    res.json(analytics.parse(data));
  });

  router.get("/analytics/usage", staffOnly, async (req, res) => {
    const { from, to, by } = parseInput(
      usageBreakdownQuery,
      req.query,
      invalidDates,
    );
    if (from > to) throw new RequestError(400, "INVALID_INPUT", invalidDates);
    const { data, error } = await createAdminSupabase(env).rpc(
      "read_usage_breakdown",
      { from_date: from, to_date: to, by_conversation: by === "CONVERSATION" },
    );
    if (error) throw new Error("Could not load the usage breakdown.");
    res.json(usageBreakdown.parse(data));
  });

  return router;
}

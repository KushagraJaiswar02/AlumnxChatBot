import {
  auditEntry,
  changeAccountStatus,
  id,
  managedAccount,
  recommendModeration,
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
import { recordAudit } from "../analytics/events.js";
import { requireRole } from "../auth/authenticate.js";

const accountColumns =
  "id,role,status,displayName:display_name,createdAt:created_at";
const moderationActions = [
  "SUSPEND_RECOMMENDED",
  "RESTORE_RECOMMENDED",
  "ACCOUNT_SUSPENDED",
  "ACCOUNT_RESTORED",
];

export function createAdminRouter(env: Environment) {
  const router = Router();
  const staffOnly = requireRole("STAFF", "ADMIN");
  const adminOnly = requireRole("ADMIN");

  async function auditHistory(actions?: string[]) {
    let query = createAdminSupabase(env)
      .from("audit_events")
      .select(
        "id,action,detail,success,targetId:target_id,actorId:actor_id,createdAt:created_at,actor:profiles!audit_events_actor_id_fkey(display_name),target:profiles!audit_events_target_id_fkey(display_name)",
      )
      .order("created_at", { ascending: false })
      .limit(200);
    if (actions) query = query.in("action", actions);
    const { data, error } = await query;
    if (error) throw new Error("Could not load audit history.");
    const label = (accountId: string | null, related: unknown) => {
      if (!accountId) return null;
      const name =
        related && typeof related === "object" && "display_name" in related
          ? related.display_name
          : null;
      return typeof name === "string" ? name : "User " + accountId.slice(0, 8);
    };
    return data.map((row) =>
      auditEntry.parse({
        ...row,
        actor: label(row.actorId, row.actor),
        target: label(row.targetId, row.target),
      }),
    );
  }

  router.get("/admin/accounts", staffOnly, async (_req, res) => {
    const admin = createAdminSupabase(env);
    const [profiles, users] = await Promise.all([
      admin
        .from("profiles")
        .select(accountColumns)
        .order("created_at", { ascending: false })
        .limit(1000),
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    ]);
    if (profiles.error || users.error)
      throw new Error("Could not load accounts.");
    const emails = new Map(
      users.data.users.map((user) => [user.id, user.email ?? null]),
    );
    res.json(
      profiles.data.map((row) =>
        managedAccount.parse({ ...row, email: emails.get(row.id) ?? null }),
      ),
    );
  });

  router.post(
    "/admin/accounts/:id/recommendations",
    staffOnly,
    async (req, res) => {
      const targetId = parseInput(
        id,
        req.params.id,
        "The account ID is invalid.",
      );
      const { action, reason } = parseInput(
        recommendModeration,
        req.body,
        "Choose an action and give a reason.",
      );
      const admin = createAdminSupabase(env);
      const { data, error } = await admin
        .from("profiles")
        .select("id")
        .eq("id", targetId)
        .maybeSingle();
      if (error) throw new Error("Could not load the account.");
      if (!data) throw notFound("Account");
      await recordAudit(admin, {
        requestId: res.locals.requestId,
        actorId: currentActor(res).id,
        targetId,
        action: action + "_RECOMMENDED",
        detail: reason,
        success: true,
        createdAt: new Date().toISOString(),
      });
      res.status(201).json({ recorded: true });
    },
  );

  router.patch("/admin/accounts/:id/status", adminOnly, async (req, res) => {
    const targetId = parseInput(
      id,
      req.params.id,
      "The account ID is invalid.",
    );
    const { status, reason } = parseInput(
      changeAccountStatus,
      req.body,
      "Choose a status and give a reason.",
    );
    const admin = createAdminSupabase(env);
    const { data, error } = await admin
      .rpc("change_account_status", {
        acting_admin: currentActor(res).id,
        target: targetId,
        new_status: status,
        change_reason: reason,
        change_request_id: res.locals.requestId,
      })
      .select(accountColumns)
      .maybeSingle();
    if (error) throw new Error("Could not change the account status.");
    if (!data)
      throw new RequestError(
        409,
        "STATUS_UNCHANGED",
        "This account can't be changed. It may not exist, be an administrator, or already have that status.",
      );
    const { data: user } = await admin.auth.admin.getUserById(targetId);
    res.json(
      managedAccount.parse({ ...data, email: user.user?.email ?? null }),
    );
  });

  router.get("/admin/moderation", staffOnly, async (_req, res) => {
    res.json(await auditHistory(moderationActions));
  });

  router.get("/admin/audit", adminOnly, async (_req, res) => {
    res.json(await auditHistory());
  });

  return router;
}

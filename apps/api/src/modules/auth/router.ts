import { profile } from "@alumnx/shared";
import { Router } from "express";
import { z } from "zod";
import { createAdminSupabase } from "../../config/clients.js";
import type { Environment } from "../../config/env.js";
import { recordAudit } from "../analytics/events.js";
import { type Actor, platformError, requireRole } from "./authenticate.js";

const changeProfile = z.strictObject({
  displayName: z.string().trim().min(1).max(160).nullable(),
});
const inviteStaff = z.strictObject({ email: z.email().max(254) });

export function createPlatformRouter(env: Environment) {
  const router = Router();

  router.get("/me", requireRole("USER", "STAFF", "ADMIN"), (_req, res) => {
    res.json(profile.parse(res.locals.profile));
  });

  router.patch(
    "/me",
    requireRole("USER", "STAFF", "ADMIN"),
    async (req, res) => {
      const parsed = changeProfile.safeParse(req.body);
      if (!parsed.success) {
        return platformError(
          res,
          400,
          "INVALID_PROFILE",
          "Enter a valid display name.",
        );
      }
      const actor: Actor = res.locals.actor;
      const admin = createAdminSupabase(env);
      const { data, error } = await admin
        .from("profiles")
        .update({ display_name: parsed.data.displayName })
        .eq("id", actor.id)
        .eq("status", "ACTIVE")
        .select("id, role, status, displayName:display_name")
        .maybeSingle();
      if (error) {
        return platformError(
          res,
          503,
          "PROFILE_UNAVAILABLE",
          "Your profile could not be updated.",
        );
      }
      if (!data) {
        return platformError(
          res,
          403,
          "FORBIDDEN",
          "An active account is required.",
        );
      }
      res.json(profile.parse(data));
    },
  );

  router.post(
    "/admin/staff/invitations",
    requireRole("ADMIN"),
    async (req, res) => {
      const parsed = inviteStaff.safeParse(req.body);
      if (!parsed.success) {
        return platformError(
          res,
          400,
          "INVALID_INVITATION",
          "Enter a valid email address.",
        );
      }

      const actor: Actor = res.locals.actor;
      const admin = createAdminSupabase(env);
      const audit = (
        action: string,
        success: boolean,
        targetId: string | null,
      ) =>
        recordAudit(admin, {
          actorId: actor.id,
          requestId: res.locals.requestId,
          targetId,
          action,
          success,
          createdAt: new Date().toISOString(),
        });

      await audit("STAFF_INVITATION_STARTED", true, null);
      const { data: invited, error: inviteError } =
        await admin.auth.admin.inviteUserByEmail(parsed.data.email);
      if (inviteError || !invited.user) {
        await audit("STAFF_INVITATION_REJECTED", false, null);
        return platformError(
          res,
          502,
          "INVITATION_FAILED",
          "The staff invitation could not be created.",
        );
      }

      const { data: staff, error: staffError } = await admin
        .from("profiles")
        .update({ role: "STAFF" })
        .eq("id", invited.user.id)
        .eq("role", "USER")
        .eq("status", "ACTIVE")
        .select("id, role, status, displayName:display_name")
        .maybeSingle();
      const account = staffError ? undefined : profile.safeParse(staff);
      if (!account?.success) {
        await audit("STAFF_ROLE_ASSIGNMENT_FAILED", false, null);
        return platformError(
          res,
          502,
          "STAFF_ROLE_ASSIGNMENT_FAILED",
          "The invitation was sent, but staff access could not be assigned.",
        );
      }
      await audit("STAFF_INVITATION_COMPLETED", true, account.data.id);
      res.status(201).json(account.data);
    },
  );

  return router;
}

import { id, profile } from "@alumnx/shared";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { createAdminSupabase } from "../../config/clients.js";
import { type Environment, readEnvironment } from "../../config/env.js";
import { recordAudit } from "../analytics/events.js";

export async function provisionAdmin(
  env: Environment,
  accountId: string,
  requestId: string,
) {
  const targetId = id.parse(accountId);
  id.parse(requestId);
  const admin = createAdminSupabase(env);
  const { data, error } = await admin.auth.admin.getUserById(targetId);
  if (error || !data.user?.email_confirmed_at) {
    throw new Error(
      "Admin provisioning requires an existing verified account.",
    );
  }

  const audit = (action: string, success: boolean) =>
    recordAudit(admin, {
      requestId,
      actorId: null,
      targetId,
      action,
      success,
      createdAt: new Date().toISOString(),
    });

  await audit("ADMIN_PROVISIONING_STARTED", true);
  const { data: updated, error: updateError } = await admin
    .from("profiles")
    .update({ role: "ADMIN" })
    .eq("id", targetId)
    .eq("status", "ACTIVE")
    .select("id, role, status, displayName:display_name")
    .maybeSingle();
  const result = updateError ? undefined : profile.safeParse(updated);
  if (!result?.success) {
    await audit("ADMIN_PROVISIONING_FAILED", false);
    throw new Error("Admin provisioning could not update the active account.");
  }

  await audit("ADMIN_PROVISIONED", true);
  return result.data;
}

const entryPath = process.argv[1];
if (entryPath && import.meta.url === pathToFileURL(entryPath).href) {
  const accountId = process.argv[2];
  try {
    if (!accountId || process.argv.length !== 3) {
      throw new Error("Pass the UUID of an existing verified account.");
    }
    await provisionAdmin(readEnvironment(), accountId, randomUUID());
    console.info("Administrator access assigned.");
  } catch {
    console.error(
      "Admin provisioning failed. Check the account ID, service configuration, and audit history.",
    );
    process.exitCode = 1;
  }
}

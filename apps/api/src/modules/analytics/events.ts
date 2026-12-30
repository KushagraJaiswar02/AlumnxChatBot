import { auditEvent, usageEvent } from "@alumnx/shared";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";

export async function recordUsage(
  client: SupabaseClient,
  input: z.input<typeof usageEvent>,
) {
  const event = usageEvent.parse(input);
  const { error } = await client.from("usage_events").upsert(
    {
      call_id: event.callId,
      request_id: event.requestId,
      user_id: event.userId,
      conversation_id: event.conversationId,
      message_id: event.messageId,
      workflow: event.workflow,
      stage: event.stage,
      model: event.model,
      input_tokens: event.inputTokens,
      output_tokens: event.outputTokens,
      total_tokens: event.totalTokens,
      estimated_cost_usd: event.estimatedCostUsd,
      pricing_version: event.pricingVersion,
      duration_ms: event.durationMs,
      success: event.success,
      created_at: event.createdAt,
    },
    { onConflict: "call_id", ignoreDuplicates: true },
  );
  if (error) throw new Error("Unable to record model usage.");
}

export async function recordAudit(
  client: SupabaseClient,
  input: z.input<typeof auditEvent>,
) {
  const event = auditEvent.parse(input);
  const { error } = await client.from("audit_events").insert({
    request_id: event.requestId,
    actor_id: event.actorId,
    target_id: event.targetId,
    action: event.action,
    detail: event.detail,
    success: event.success,
    created_at: event.createdAt,
  });
  if (error) throw new Error("Unable to record an audit event.");
}

import { useCallback } from "react";
import type { ChatApi } from "./lib/chat-api";
import { usageSummary } from "./lib/format";
import { useLoad } from "./lib/use-load";

// A change in `activity` means new billable work may have been recorded.
export function UsageReadout({
  api,
  conversationId,
  activity,
}: {
  api: ChatApi;
  conversationId: string;
  activity: string;
}) {
  const { data, error } = useLoad(
    useCallback(
      (signal: AbortSignal) => {
        void activity;
        return api.usage(conversationId, signal);
      },
      [api, conversationId, activity],
    ),
  );
  if (error) return <p className="usage-readout">Usage is unavailable.</p>;
  if (!data || data.conversation.calls === 0) return null;
  return (
    <p className="usage-readout">
      This conversation: {usageSummary(data.conversation)}
    </p>
  );
}

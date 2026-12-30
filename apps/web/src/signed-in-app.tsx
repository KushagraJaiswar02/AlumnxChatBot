import type { Session, SupabaseClient } from "@supabase/supabase-js";
import {
  lazy,
  Suspense,
  useCallback,
  useMemo,
  useSyncExternalStore,
} from "react";
import { ChatWorkspace } from "./chat-workspace";
import { createChatApi } from "./lib/chat-api";
import { useLoad } from "./lib/use-load";

const Dashboard = lazy(() => import("./dashboard/dashboard"));

function subscribeToHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

export function SignedInApp({
  session,
  client,
}: {
  session: Session;
  client: SupabaseClient;
}) {
  const accessToken = session.access_token;
  const api = useMemo(() => createChatApi(accessToken), [accessToken]);
  const hash = useSyncExternalStore(
    subscribeToHash,
    () => window.location.hash,
  );
  const profile = useLoad(
    useCallback((signal: AbortSignal) => api.me(signal), [api]),
  );
  const role = profile.data?.role;
  const canViewDashboard = role === "STAFF" || role === "ADMIN";
  const onDashboard = hash === "#/dashboard";

  // Chat stays mounted so a draft or pending answer survives a dashboard visit.
  return (
    <>
      <div hidden={onDashboard}>
        <ChatWorkspace
          api={api}
          session={session}
          client={client}
          showDashboard={canViewDashboard}
          canDeleteAccount={role === "USER" || role === "STAFF"}
        />
      </div>
      {onDashboard &&
        (profile.data && canViewDashboard ? (
          <Suspense
            fallback={
              <p className="page-state" role="status">
                Loading dashboard…
              </p>
            }
          >
            <Dashboard accessToken={accessToken} profile={profile.data} />
          </Suspense>
        ) : (
          <main className="page-state">
            {profile.loading ? (
              <p role="status">Checking your access…</p>
            ) : profile.error ? (
              <p role="alert">
                {profile.error}{" "}
                <button className="text-button" onClick={profile.reload}>
                  Retry
                </button>
              </p>
            ) : (
              <p>The dashboard is available to staff and administrators.</p>
            )}
            <a className="text-button" href="#/">
              Back to chat
            </a>
          </main>
        ))}
    </>
  );
}

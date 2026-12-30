import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { AuthScreen } from "./auth";
import { ChatWorkspace } from "./chat-workspace";
import { createBrowserSupabase } from "./lib/supabase";
import "./styles.css";

function configureAuth(): { client: SupabaseClient | null; error: string } {
  try {
    return { client: createBrowserSupabase(), error: "" };
  } catch {
    return {
      client: null,
      error: "Sign-in is not configured for this workspace.",
    };
  }
}

const auth = configureAuth();

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(!!auth.client);
  const [startupError, setStartupError] = useState(auth.error);
  const [attempt, setAttempt] = useState(0);
  const client = auth.client;

  useEffect(() => {
    if (!client) return;
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setLoading(false);
    });
    let active = true;
    void client.auth
      .getSession()
      .then(({ error }) => {
        if (active && error) {
          setStartupError("Could not check your session. Try again.");
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setStartupError("Could not check your session. Try again.");
          setLoading(false);
        }
      });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [client, attempt]);

  if (client && session) {
    return (
      <ChatWorkspace key={session.user.id} session={session} client={client} />
    );
  }

  return (
    <AuthScreen
      client={client}
      loading={loading}
      startupError={startupError}
      retry={() => {
        setStartupError("");
        setLoading(true);
        setAttempt((previous) => previous + 1);
      }}
    />
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing application root");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

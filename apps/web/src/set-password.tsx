import type { SupabaseClient } from "@supabase/supabase-js";
import { useState, type FormEvent } from "react";
import { Brand } from "./icons";

export function SetPasswordScreen({
  client,
  onDone,
}: {
  client: SupabaseClient;
  onDone: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password"));
    setPending(true);
    setError("");
    try {
      const result = await client.auth.updateUser({ password });
      if (result.error) setError(result.error.message);
      else onDone();
    } catch {
      setError("Could not save your password. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="auth-form-panel">
      <div className="auth-inner">
        <Brand />
        <h2>Choose a password</h2>
        <form className="auth-form" onSubmit={(event) => void submit(event)}>
          <label htmlFor="new-password">New password</label>
          <input
            id="new-password"
            type="password"
            name="password"
            autoComplete="new-password"
            minLength={6}
            required
            disabled={pending}
          />
          {error && (
            <p className="notice" role="alert">
              {error}
            </p>
          )}
          <button className="primary-button auth-submit" disabled={pending}>
            {pending ? "Please wait…" : "Save password"}
          </button>
        </form>
      </div>
    </main>
  );
}

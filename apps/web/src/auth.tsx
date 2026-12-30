import type { SupabaseClient } from "@supabase/supabase-js";
import { useState, type FormEvent } from "react";
import { Brand, Icon } from "./icons";

export function AuthScreen({
  client,
  loading,
  startupError,
  linkError,
  retry,
}: {
  client: SupabaseClient | null;
  loading: boolean;
  startupError: string;
  linkError: string;
  retry: () => void;
}) {
  const [signUp, setSignUp] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(linkError);
  const [notice, setNotice] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client || pending) return;

    const data = new FormData(event.currentTarget);
    const email = String(data.get("email")).trim();
    const password = String(data.get("password"));
    setPending(true);
    setError("");
    setNotice("");
    try {
      const result = signUp
        ? await client.auth.signUp({ email, password })
        : await client.auth.signInWithPassword({ email, password });

      if (result.error) setError(result.error.message);
      else if (signUp && !result.data.session)
        setNotice("Check your email to confirm your account, then sign in.");
    } catch {
      setError("Could not reach the sign-in service. Try again.");
    } finally {
      setPending(false);
    }
  }

  async function resetPassword(form: HTMLFormElement | null) {
    if (!client || !form) return;
    const email = String(new FormData(form).get("email")).trim();
    setError("");
    setNotice("");
    if (!email) {
      setError("Enter your email address first.");
      return;
    }
    setPending(true);
    try {
      const result = await client.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin,
      });
      if (result.error) setError(result.error.message);
      else setNotice("If that account exists, a reset link is on its way.");
    } catch {
      setError("Could not reach the sign-in service. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-intro">
        <Brand />
        <div className="auth-intro-copy">
          <span className="intro-icon">
            <Icon name="brand" size={34} />
          </span>
          <h1>
            Make your
            <br />
            {" next move."}
          </h1>
          <p>
            Explore Alumnx AI Labs and keep your career questions in one
            workspace.
          </p>
        </div>
      </section>
      <section className="auth-form-panel" aria-labelledby="auth-title">
        <div className="auth-inner">
          <h2 id="auth-title">{signUp ? "Create your account" : "Sign in"}</h2>
          {loading ? (
            <p role="status" className="muted">
              Checking your session…
            </p>
          ) : startupError ? (
            <div className="notice" role="alert">
              <p>{startupError}</p>
              {client && (
                <button className="text-button" onClick={retry}>
                  Try again
                </button>
              )}
            </div>
          ) : (
            <>
              <form className="auth-form" onSubmit={submit}>
                <label htmlFor="email">Email address</label>
                <input
                  id="email"
                  type="email"
                  name="email"
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                  disabled={pending}
                />
                <label htmlFor="password">Password</label>
                <input
                  id="password"
                  type="password"
                  name="password"
                  placeholder="Enter password"
                  autoComplete={signUp ? "new-password" : "current-password"}
                  minLength={signUp ? 6 : undefined}
                  required
                  disabled={pending}
                />
                {error && (
                  <p className="notice" role="alert">
                    {error}
                  </p>
                )}
                {notice && (
                  <p className="status-note" role="status">
                    {notice}
                  </p>
                )}
                <button
                  className="primary-button auth-submit"
                  disabled={pending}
                >
                  {pending
                    ? "Please wait…"
                    : signUp
                      ? "Create account"
                      : "Sign in"}
                  <Icon name="open" size={16} />
                </button>
                {!signUp && (
                  <button
                    type="button"
                    className="text-button"
                    disabled={pending}
                    onClick={(event) =>
                      void resetPassword(event.currentTarget.form)
                    }
                  >
                    Forgot password?
                  </button>
                )}
              </form>
              <div className="auth-option">
                {signUp ? "Have an account?" : "New to Alumnx AI?"}{" "}
                <button
                  className="text-button"
                  disabled={pending}
                  onClick={() => {
                    setSignUp(!signUp);
                    setError("");
                    setNotice("");
                  }}
                >
                  {signUp ? "Sign in" : "Create an account"}
                </button>
              </div>
            </>
          )}
        </div>
      </section>
    </main>
  );
}

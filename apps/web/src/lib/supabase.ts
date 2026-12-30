import { createClient } from "@supabase/supabase-js";

export function createBrowserSupabase() {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase sign-in is not configured.");
  return createClient(url, key);
}

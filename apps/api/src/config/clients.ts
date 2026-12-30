import { GoogleGenAI } from "@google/genai";
import { QdrantClient } from "@qdrant/js-client-rest";
import { createClient } from "@supabase/supabase-js";
import type { Environment } from "./env.js";

export function createRequestSupabase(env: Environment, accessToken: string) {
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    throw new Error("Supabase is not configured.");
  }
  return createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: "Bearer " + accessToken } },
  });
}

export function createAdminSupabase(env: Environment) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
    throw new Error("Privileged Supabase access is not configured.");
  }
  return createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function createGemini(env: Environment) {
  if (!env.GEMINI_API_KEY) throw new Error("Gemini is not configured.");
  return new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
}

export function createQdrant(env: Environment) {
  if (!env.QDRANT_URL) throw new Error("Qdrant is not configured.");
  return new QdrantClient({
    url: env.QDRANT_URL,
    apiKey: env.QDRANT_API_KEY,
    checkCompatibility: false,
    timeout: 10_000,
  });
}

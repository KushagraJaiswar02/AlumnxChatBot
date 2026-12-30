import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const environmentSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  HOST: z.string().trim().min(1).default("127.0.0.1"),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).optional(),
  SUPABASE_URL: z.url().optional(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1).optional(),
  SUPABASE_SECRET_KEY: z.string().min(1).optional(),
  GEMINI_API_KEY: z.string().min(1).optional(),
  GEMINI_FLASH_MODEL: z.string().min(1).optional(),
  GEMINI_EMBEDDING_MODEL: z.string().min(1).optional(),
  GEMINI_PRICING_JSON: z.string().trim().min(1).optional(),
  QDRANT_URL: z.url().optional(),
  QDRANT_API_KEY: z.string().min(1).optional(),
  QDRANT_COLLECTION: z.string().min(1).default("alumnx_knowledge"),
  ALUMNX_MCP_URL: z.url({ protocol: /^https$/ }).optional(),
});

export type Environment = z.infer<typeof environmentSchema>;

export function readEnvironment() {
  const path = fileURLToPath(new URL("../../../../.env", import.meta.url));
  if (existsSync(path)) process.loadEnvFile(path);
  const values = Object.fromEntries(
    Object.entries(process.env).filter(([, value]) => value?.trim()),
  );
  const parsed = environmentSchema.safeParse(values);
  if (!parsed.success) {
    const fields = parsed.error.issues.map(({ path }) => path.join("."));
    throw new Error("Invalid configuration: " + fields.join(", "));
  }
  return parsed.data;
}

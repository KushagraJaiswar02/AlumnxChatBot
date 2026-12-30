import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { z } from "zod";
import type { Environment } from "../../config/env.js";

export const jobsTool = z.enum([
  "search_jobs_by_resume",
  "search_jobs_by_keyword",
]);

export async function connectJobsMcp(env: Environment) {
  const url = z.url({ protocol: /^https$/ }).parse(env.ALUMNX_MCP_URL);
  const client = new Client({ name: "alumnx-chatbot", version: "0.0.0" });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(url)));
  } catch {
    await client.close().catch(() => undefined);
    throw new Error("Could not connect to the Alumnx Jobs service.");
  }

  return {
    listTools: () => client.listTools(),
    search: (name: z.infer<typeof jobsTool>, args: Record<string, unknown>) =>
      client.callTool({ name: jobsTool.parse(name), arguments: args }),
    close: () => client.close(),
  };
}

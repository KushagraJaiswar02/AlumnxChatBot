import { setTimeout as wait } from "node:timers/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
  StreamableHTTPClientTransport,
  StreamableHTTPError,
} from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  ErrorCode,
  McpError,
  type Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { Environment } from "../../config/env.js";

export const jobsTool = z.enum([
  "search_jobs_by_resume",
  "search_jobs_by_keyword",
]);

export const jobsSearchRequest = z.discriminatedUnion("name", [
  z.strictObject({
    name: z.literal(jobsTool.enum.search_jobs_by_keyword),
    arguments: z.strictObject({
      keyword: z.string().trim().min(1),
      topN: z.number().optional(),
    }),
  }),
  z.strictObject({
    name: z.literal(jobsTool.enum.search_jobs_by_resume),
    arguments: z.strictObject({
      resumeText: z.string().trim().min(1),
      topN: z.number().optional(),
    }),
  }),
]);

const endpoint = z.url({ protocol: /^https$/ });
const timeout = 5_000;
const maxToolPages = 5;

export async function discoverJobsSearchTools(
  client: Pick<Client, "listTools">,
) {
  const tools = new Map<string, Tool>();
  let cursor: string | undefined;
  try {
    for (let page = 0; page < maxToolPages; page++) {
      const result = await client.listTools({ cursor }, { timeout });
      for (const tool of result.tools) {
        if (jobsTool.safeParse(tool.name).success) tools.set(tool.name, tool);
      }
      if (!result.nextCursor || tools.size === jobsTool.options.length) {
        return [...tools.values()];
      }
      cursor = result.nextCursor;
    }
  } catch {
    throw new Error("Could not discover Alumnx Jobs search tools.");
  }
  throw new Error("Alumnx Jobs tool discovery exceeded its page limit.");
}

function isTransient(error: unknown) {
  if (error instanceof McpError) return error.code === ErrorCode.RequestTimeout;
  if (error instanceof StreamableHTTPError) {
    const code = error.code;
    return code === 429 || (code !== undefined && code >= 500 && code <= 599);
  }
  return false;
}

export async function runJobsSearch(
  client: Pick<Client, "callTool">,
  request: z.infer<typeof jobsSearchRequest>,
) {
  const parsed = jobsSearchRequest.safeParse(request);
  if (!parsed.success) throw new Error("Invalid Alumnx Jobs search.");
  const attempt = () =>
    client.callTool(parsed.data, undefined, { timeout: 12_000 });
  const result = await attempt()
    .catch(async (error: unknown) => {
      if (!isTransient(error)) throw error;
      await wait(200);
      return attempt();
    })
    .catch(() => null);
  // Provider errors may contain the private endpoint, so only a generic message leaves this module.
  if (!result) throw new Error("Alumnx Jobs search is unavailable.");
  if (result.isError)
    throw new Error("Alumnx Jobs could not complete this search.");
  return result.content;
}

export async function connectJobsMcp(env: Environment) {
  const url = endpoint.safeParse(env.ALUMNX_MCP_URL);
  if (!url.success) throw new Error("Alumnx Jobs is not configured.");

  const client = new Client({ name: "alumnx-chatbot", version: "0.0.0" });
  try {
    const transport = new StreamableHTTPClientTransport(new URL(url.data), {
      requestInit: { redirect: "error" },
    });
    await client.connect(transport, { timeout });
  } catch {
    await client.close().catch(() => undefined);
    throw new Error("Could not connect to the Alumnx Jobs service.");
  }

  return {
    listSearchTools: () => discoverJobsSearchTools(client),
    search: (request: z.infer<typeof jobsSearchRequest>) =>
      runJobsSearch(client, request),
    close: () => client.close(),
  };
}

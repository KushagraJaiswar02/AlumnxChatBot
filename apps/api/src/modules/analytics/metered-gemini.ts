import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { setTimeout as wait } from "node:timers/promises";
import type {
  EmbedContentParameters,
  EmbedContentResponse,
  GenerateContentParameters,
  GenerateContentResponse,
  GoogleGenAI,
} from "@google/genai";
import type { usageEvent } from "@alumnx/shared";
import { z } from "zod";
import { createAdminSupabase, createGemini } from "../../config/clients.js";
import type { Environment } from "../../config/env.js";
import { recordUsage } from "./events.js";

export interface ModelUsageContext {
  requestId: string;
  userId: string | null;
  conversationId: string | null;
  workflow: string;
  stage: string;
}

type Models = Pick<GoogleGenAI["models"], "generateContent" | "embedContent">;
type RecordUsage = (event: z.input<typeof usageEvent>) => Promise<void>;

interface MeterDependencies {
  models: Models;
  record: RecordUsage;
}

interface TokenUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  cachedInputTokens: number | null;
}

const unknownUsage: TokenUsage = {
  inputTokens: null,
  outputTokens: null,
  totalTokens: null,
  cachedInputTokens: null,
};

const rateSchema = z.strictObject({
  inputUsdPerMillion: z.number().nonnegative(),
  outputUsdPerMillion: z.number().nonnegative(),
  cachedInputUsdPerMillion: z.number().nonnegative().optional(),
});

const pricingSchema = z.strictObject({
  version: z.string().trim().min(1).max(160),
  models: z.record(z.string().trim().min(1).max(160), rateSchema),
});

function readPricing(value: string | undefined) {
  if (value === undefined) return;

  try {
    const parsed: unknown = JSON.parse(value);
    return pricingSchema.parse(parsed);
  } catch {
    throw new Error("Invalid GEMINI_PRICING_JSON configuration.");
  }
}

function tokenCount(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 2_147_483_647
    ? value
    : null;
}

function generationTokens(
  response: GenerateContentResponse,
  explicitCache: boolean,
): TokenUsage {
  const usage = response.usageMetadata;
  if (!usage) return unknownUsage;

  const prompt = tokenCount(usage.promptTokenCount);
  const toolPrompt = tokenCount(usage.toolUsePromptTokenCount ?? 0);
  const candidates = tokenCount(usage.candidatesTokenCount);
  const thoughts = tokenCount(usage.thoughtsTokenCount ?? 0);
  const total = tokenCount(usage.totalTokenCount);

  const inputTokens =
    prompt === null || toolPrompt === null
      ? null
      : tokenCount(prompt + toolPrompt);
  const outputTokens =
    candidates !== null && thoughts !== null
      ? tokenCount(candidates + thoughts)
      : usage.candidatesTokenCount === undefined &&
          total !== null &&
          inputTokens !== null
        ? tokenCount(total - inputTokens)
        : null;

  return {
    inputTokens,
    outputTokens,
    totalTokens:
      total ??
      (inputTokens !== null && outputTokens !== null
        ? tokenCount(inputTokens + outputTokens)
        : null),
    cachedInputTokens: tokenCount(
      usage.cachedContentTokenCount ?? (explicitCache ? null : 0),
    ),
  };
}

const embeddingUsageSchema = z.object({
  usageMetadata: z.object({ promptTokenCount: z.number().optional() }),
});

function embeddingTokens(response: EmbedContentResponse): TokenUsage {
  const parsed = embeddingUsageSchema.safeParse(response);
  const prompt = parsed.success
    ? tokenCount(parsed.data.usageMetadata.promptTokenCount)
    : null;
  const counts = response.embeddings?.map((embedding) =>
    tokenCount(embedding.statistics?.tokenCount),
  );
  const perInputTotal =
    counts?.length && counts.every((count) => count !== null)
      ? tokenCount(counts.reduce((sum, count) => sum + count, 0))
      : null;
  const inputTokens = prompt ?? perInputTotal;

  return {
    inputTokens,
    outputTokens: 0,
    totalTokens: inputTokens,
    cachedInputTokens: 0,
  };
}

// Typical calls finish in 1 to 4 seconds, so retrying a stalled one beats waiting for it.
const requestTimeoutMs = 15_000;

// Keeps the HTTP status for logs and leaves out provider text, which can echo the prompt.
export class GeminiRequestError extends Error {
  readonly retryAfterMs: number | null;

  constructor(source: unknown) {
    const status =
      source instanceof Error && "status" in source ? source.status : undefined;
    super(
      typeof status === "number"
        ? "Gemini request failed with status " + status + "."
        : "Gemini request failed.",
    );
    const requested = /"retryDelay":\s*"([\d.]+)s"/.exec(
      source instanceof Error ? source.message : "",
    )?.[1];
    if (status === 429) this.retryAfterMs = Number(requested ?? 5) * 1000;
    // A missing status means a timeout or dropped connection.
    else
      this.retryAfterMs =
        typeof status !== "number" || status >= 500 ? 1000 : null;
  }
}

const embedResponseSchema = z.object({
  embeddings: z.array(z.object({ values: z.array(z.number()) })),
  usageMetadata: z.unknown().optional(),
});

// The SDK drops usageMetadata from embedding responses, so call the REST endpoint directly.
async function embedWithUsage(
  apiKey: string,
  { model, contents, config }: EmbedContentParameters,
): Promise<EmbedContentResponse> {
  const name = "models/" + model.replace(/^models\//, "");
  const items = Array.isArray(contents) ? contents : [contents];
  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/" +
      name +
      ":batchEmbedContents",
    {
      method: "POST",
      signal: AbortSignal.timeout(requestTimeoutMs),
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        requests: items.map((item) => ({
          model: name,
          content:
            typeof item === "string" ? { parts: [{ text: item }] } : item,
          outputDimensionality: config?.outputDimensionality,
          taskType: config?.taskType,
        })),
      }),
    },
  );
  if (!response.ok)
    throw Object.assign(new Error("Gemini embedding request failed."), {
      status: response.status,
    });
  return embedResponseSchema.parse(await response.json());
}

function estimateCost(
  counts: TokenUsage,
  rate: z.infer<typeof rateSchema> | undefined,
) {
  const { inputTokens, outputTokens, cachedInputTokens } = counts;
  if (
    !rate ||
    inputTokens === null ||
    outputTokens === null ||
    cachedInputTokens === null ||
    cachedInputTokens > inputTokens ||
    (cachedInputTokens > 0 && rate.cachedInputUsdPerMillion === undefined)
  ) {
    return null;
  }

  const cost =
    ((inputTokens - cachedInputTokens) / 1_000_000) * rate.inputUsdPerMillion +
    (cachedInputTokens / 1_000_000) * (rate.cachedInputUsdPerMillion ?? 0) +
    (outputTokens / 1_000_000) * rate.outputUsdPerMillion;

  return Number.isFinite(cost) ? cost : null;
}

const maxRetryWaitMs = 20_000;

// Retries once when Gemini is busy. Each attempt is recorded as its own call.
async function retryWhenBusy<Response>(attempt: () => Promise<Response>) {
  try {
    return await attempt();
  } catch (error) {
    if (
      !(error instanceof GeminiRequestError) ||
      error.retryAfterMs === null ||
      error.retryAfterMs > maxRetryWaitMs
    )
      throw error;
    await wait(error.retryAfterMs);
    return attempt();
  }
}

export function createMeteredGemini(
  env: Environment,
  dependencies?: MeterDependencies,
) {
  const pricing = readPricing(env.GEMINI_PRICING_JSON);
  let bindings = dependencies;

  function clients() {
    if (!bindings) {
      const gemini = createGemini(env).models;
      const apiKey = env.GEMINI_API_KEY!;
      const models: Models = {
        generateContent: (parameters) => gemini.generateContent(parameters),
        embedContent: (parameters) => embedWithUsage(apiKey, parameters),
      };
      const supabase = createAdminSupabase(env);
      bindings = { models, record: (event) => recordUsage(supabase, event) };
    }
    return bindings;
  }

  async function measure<Response>(
    context: ModelUsageContext,
    model: string,
    invoke: (models: Models) => Promise<Response>,
    readUsage: (response: Response) => TokenUsage,
  ): Promise<Response> {
    const { models, record } = clients();
    const createdAt = new Date().toISOString();
    const start = performance.now();
    const callId = randomUUID();
    const modelKey = model.replace(/^models\//, "");
    const rate =
      pricing && Object.hasOwn(pricing.models, modelKey)
        ? pricing.models[modelKey]
        : undefined;

    async function write(success: boolean, usage: TokenUsage) {
      await record({
        requestId: context.requestId,
        userId: context.userId,
        conversationId: context.conversationId,
        workflow: context.workflow,
        stage: context.stage,
        messageId: null,
        callId,
        model: modelKey,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        totalTokens: usage.totalTokens,
        estimatedCostUsd: estimateCost(usage, rate),
        pricingVersion: rate ? (pricing?.version ?? null) : null,
        durationMs: Math.round(performance.now() - start),
        success,
        createdAt,
      });
    }

    let response: Response;
    try {
      response = await invoke(models);
    } catch (error) {
      await write(false, unknownUsage);
      throw new GeminiRequestError(error);
    }

    await write(true, readUsage(response));
    return response;
  }

  return {
    generate(
      context: ModelUsageContext,
      parameters: GenerateContentParameters,
    ) {
      return retryWhenBusy(() =>
        measure(
          context,
          parameters.model,
          (models) =>
            models.generateContent({
              ...parameters,
              config: {
                ...parameters.config,
                automaticFunctionCalling: { disable: true },
                httpOptions: {
                  timeout: requestTimeoutMs,
                  ...parameters.config?.httpOptions,
                  retryOptions: { attempts: 1 },
                },
              },
            }),
          (response) =>
            generationTokens(response, !!parameters.config?.cachedContent),
        ),
      );
    },
    embed(context: ModelUsageContext, parameters: EmbedContentParameters) {
      return retryWhenBusy(() =>
        measure(
          context,
          parameters.model,
          (models) =>
            models.embedContent({
              ...parameters,
              config: {
                ...parameters.config,
                httpOptions: {
                  ...parameters.config?.httpOptions,
                  retryOptions: { attempts: 1 },
                },
              },
            }),
          embeddingTokens,
        ),
      );
    },
  };
}

export type MeteredGemini = ReturnType<typeof createMeteredGemini>;

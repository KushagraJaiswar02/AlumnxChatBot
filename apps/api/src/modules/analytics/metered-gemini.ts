import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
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

export function createMeteredGemini(
  env: Environment,
  dependencies?: MeterDependencies,
) {
  const pricing = readPricing(env.GEMINI_PRICING_JSON);
  let bindings = dependencies;

  function clients() {
    if (!bindings) {
      const models = createGemini(env).models;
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
    } catch {
      await write(false, unknownUsage);
      throw new Error("Gemini request failed.");
    }

    await write(true, readUsage(response));
    return response;
  }

  return {
    generate(
      context: ModelUsageContext,
      parameters: GenerateContentParameters,
    ) {
      return measure(
        context,
        parameters.model,
        (models) =>
          models.generateContent({
            ...parameters,
            config: {
              ...parameters.config,
              automaticFunctionCalling: { disable: true },
              httpOptions: {
                ...parameters.config?.httpOptions,
                retryOptions: { attempts: 1 },
              },
            },
          }),
        (response) =>
          generationTokens(response, !!parameters.config?.cachedContent),
      );
    },
    embed(context: ModelUsageContext, parameters: EmbedContentParameters) {
      return measure(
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
      );
    },
  };
}

export type MeteredGemini = ReturnType<typeof createMeteredGemini>;

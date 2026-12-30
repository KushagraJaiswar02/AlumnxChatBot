import { randomUUID } from "node:crypto";
import { EmbedContentResponse, GenerateContentResponse } from "@google/genai";
import { describe, expect, it, vi } from "vitest";
import type { Environment } from "../apps/api/src/config/env.js";
import {
  createMeteredGemini,
  type ModelUsageContext,
} from "../apps/api/src/modules/analytics/metered-gemini.js";

const environment: Environment = {
  PORT: 3001,
  HOST: "127.0.0.1",
  QDRANT_COLLECTION: "fixture",
};

const pricing = JSON.stringify({
  version: "fixture-rate-1",
  models: {
    "generation-fixture": {
      inputUsdPerMillion: 2,
      outputUsdPerMillion: 8,
      cachedInputUsdPerMillion: 0.5,
    },
    "embedding-fixture": {
      inputUsdPerMillion: 0.2,
      outputUsdPerMillion: 0,
    },
  },
});

const context: ModelUsageContext = {
  requestId: randomUUID(),
  userId: randomUUID(),
  conversationId: randomUUID(),
  workflow: "knowledge",
  stage: "answer",
};

function fixture(config = pricing) {
  const models = {
    generateContent: vi.fn(),
    embedContent: vi.fn(),
  };
  const record = vi.fn().mockResolvedValue(undefined);
  const gemini = createMeteredGemini(
    { ...environment, GEMINI_PRICING_JSON: config },
    { models, record },
  );

  return { models, record, gemini };
}

const generationRequest = {
  model: "models/generation-fixture",
  contents: "Synthetic prompt",
};

const embeddingRequest = {
  model: "embedding-fixture",
  contents: ["Synthetic input A", "Synthetic input B"],
};

describe("metered Gemini adapter", () => {
  it("records cached input, tool prompts and thinking tokens using versioned rates", async () => {
    const { models, record, gemini } = fixture();
    const response = Object.assign(new GenerateContentResponse(), {
      usageMetadata: {
        promptTokenCount: 100,
        toolUsePromptTokenCount: 5,
        candidatesTokenCount: 30,
        thoughtsTokenCount: 20,
        totalTokenCount: 155,
        cachedContentTokenCount: 25,
      },
    });
    models.generateContent.mockResolvedValue(response);

    await expect(gemini.generate(context, generationRequest)).resolves.toBe(
      response,
    );

    expect(models.generateContent).toHaveBeenCalledTimes(1);
    expect(models.generateContent).toHaveBeenCalledWith({
      ...generationRequest,
      config: {
        automaticFunctionCalling: { disable: true },
        httpOptions: { timeout: 15_000, retryOptions: { attempts: 1 } },
      },
    });
    expect(record).toHaveBeenCalledExactlyOnceWith({
      ...context,
      callId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      messageId: null,
      model: "generation-fixture",
      inputTokens: 105,
      outputTokens: 50,
      totalTokens: 155,
      estimatedCostUsd: expect.closeTo(0.0005725, 10),
      pricingVersion: "fixture-rate-1",
      durationMs: expect.any(Number),
      createdAt: expect.any(String),
      success: true,
    });
  });

  it("does not forward unrelated context fields into telemetry", async () => {
    const { models, record, gemini } = fixture();
    models.generateContent.mockResolvedValue(new GenerateContentResponse());
    await gemini.generate({ ...context, stage: "fixture" }, generationRequest);
    expect(record).not.toHaveBeenCalledWith(
      expect.objectContaining({ contents: generationRequest.contents }),
    );
  });

  it("leaves unreported generation tokens and unmatched prices unknown", async () => {
    const { models, record, gemini } = fixture();
    models.generateContent.mockResolvedValue(
      Object.assign(new GenerateContentResponse(), {
        usageMetadata: { promptTokenCount: 7 },
      }),
    );

    await gemini.generate(context, {
      model: "unpriced-model",
      contents: "fixture",
    });

    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        inputTokens: 7,
        outputTokens: null,
        totalTokens: null,
        estimatedCostUsd: null,
        pricingVersion: null,
        success: true,
      }),
    );
  });

  it("derives a missing candidate count from the provider total when possible", async () => {
    const { models, record, gemini } = fixture();
    models.generateContent.mockResolvedValue(
      Object.assign(new GenerateContentResponse(), {
        usageMetadata: { promptTokenCount: 20, totalTokenCount: 30 },
      }),
    );

    await gemini.generate(context, generationRequest);

    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        inputTokens: 20,
        outputTokens: 10,
        totalTokens: 30,
      }),
    );
  });

  it("leaves cost unknown when an explicit cache has no provider counts", async () => {
    const { models, record, gemini } = fixture();
    models.generateContent.mockResolvedValue(
      Object.assign(new GenerateContentResponse(), {
        usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 10 },
      }),
    );

    await gemini.generate(context, {
      ...generationRequest,
      config: { cachedContent: "cachedContents/fixture" },
    });

    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        totalTokens: 30,
        estimatedCostUsd: null,
        pricingVersion: "fixture-rate-1",
      }),
    );
  });

  it("meters an embedding batch from provider token statistics", async () => {
    const { models, record, gemini } = fixture();
    const response = Object.assign(new EmbedContentResponse(), {
      embeddings: [
        { values: [0.1, 0.2], statistics: { tokenCount: 10 } },
        { values: [0.2, 0.3], statistics: { tokenCount: 15 } },
      ],
    });
    models.embedContent.mockResolvedValue(response);

    await expect(gemini.embed(context, embeddingRequest)).resolves.toBe(
      response,
    );

    expect(models.embedContent).toHaveBeenCalledTimes(1);
    expect(models.embedContent).toHaveBeenCalledWith({
      ...embeddingRequest,
      config: { httpOptions: { retryOptions: { attempts: 1 } } },
    });
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        inputTokens: 25,
        outputTokens: 0,
        totalTokens: 25,
        estimatedCostUsd: 0.000005,
        success: true,
      }),
    );
  });

  it("preserves unknown batch counts and uses provider prompt metadata when supplied", async () => {
    const { models, record, gemini } = fixture();
    models.embedContent
      .mockResolvedValueOnce(
        Object.assign(new EmbedContentResponse(), {
          embeddings: [
            { statistics: { tokenCount: 10 } },
            { values: [0.1, 0.2] },
          ],
        }),
      )
      .mockResolvedValueOnce(
        Object.assign(new EmbedContentResponse(), {
          usageMetadata: { promptTokenCount: 22 },
          embeddings: [{ values: [0.1, 0.2] }],
        }),
      );

    await gemini.embed(context, embeddingRequest);
    await gemini.embed(context, embeddingRequest);

    expect(record).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        inputTokens: null,
        outputTokens: 0,
        totalTokens: null,
        estimatedCostUsd: null,
        success: true,
      }),
    );
    expect(record).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        inputTokens: 22,
        outputTokens: 0,
        totalTokens: 22,
        success: true,
      }),
    );
    expect(record.mock.calls[0]?.[0].callId).not.toBe(
      record.mock.calls[1]?.[0].callId,
    );
  });

  it("records a failed event and returns a safe error", async () => {
    const { models, record, gemini } = fixture();
    models.generateContent.mockRejectedValue(
      Object.assign(new Error("private vendor payload"), { status: 403 }),
    );

    await expect(gemini.generate(context, generationRequest)).rejects.toThrow(
      "Gemini request failed with status 403.",
    );

    expect(record).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        requestId: context.requestId,
        inputTokens: null,
        outputTokens: null,
        totalTokens: null,
        estimatedCostUsd: null,
        success: false,
      }),
    );
    expect(JSON.stringify(record.mock.calls)).not.toContain(
      "private vendor payload",
    );
  });

  it("surfaces a usage storage failure without another provider call", async () => {
    const { models, record, gemini } = fixture();
    models.generateContent.mockResolvedValue(new GenerateContentResponse());
    record.mockRejectedValue(new Error("Unable to record model usage."));

    await expect(gemini.generate(context, generationRequest)).rejects.toThrow(
      "Unable to record model usage.",
    );
    expect(models.generateContent).toHaveBeenCalledTimes(1);
  });

  it("rejects malformed pricing without echoing its contents", () => {
    expect(() => fixture("private invalid value")).toThrow(
      "Invalid GEMINI_PRICING_JSON configuration.",
    );
    expect(() =>
      fixture(
        JSON.stringify({
          version: "fixture",
          models: { bad: { inputUsdPerMillion: -1, outputUsdPerMillion: 0 } },
        }),
      ),
    ).toThrow("Invalid GEMINI_PRICING_JSON configuration.");
  });
});

describe("busy responses", () => {
  it("retries a gateway failure once and records both attempts", async () => {
    const { models, record, gemini } = fixture();
    models.generateContent
      .mockRejectedValueOnce(Object.assign(new Error("busy"), { status: 504 }))
      .mockResolvedValue(new GenerateContentResponse());
    await gemini.generate(context, generationRequest);
    expect(record.mock.calls.map(([event]) => event.success)).toEqual([
      false,
      true,
    ]);
  });

  it("does not retry a rejected request", async () => {
    const { models, gemini } = fixture();
    models.generateContent.mockRejectedValue(
      Object.assign(new Error("private prompt"), { status: 400 }),
    );
    await expect(gemini.generate(context, generationRequest)).rejects.toThrow(
      "Gemini request failed with status 400.",
    );
    expect(models.generateContent).toHaveBeenCalledTimes(1);
  });
});

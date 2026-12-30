import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  classifyQuestion,
  createOrchestrator,
  generateConversationAnswer,
} from "../apps/api/src/modules/conversations/orchestrator.js";
import {
  createKnowledgeOrchestrator,
  containsQuote,
} from "../apps/api/src/modules/knowledge/answer.js";
import { embeddingDimensions } from "../apps/api/src/modules/knowledge/models.js";
import { prepareKnowledge } from "../apps/api/src/modules/knowledge/source.js";

const environment = {
  PORT: 3001,
  HOST: "127.0.0.1",
  QDRANT_COLLECTION: "fixture",
  GEMINI_FLASH_MODEL: "flash",
  GEMINI_EMBEDDING_MODEL: "embedding",
};
const { chunks } = prepareKnowledge(
  "# Fees\n\nThe Standard plan costs 100 rupees.",
);
const chunk = chunks[0]!;
const input = {
  actorId: randomUUID(),
  conversationId: randomUUID(),
  requestId: randomUUID(),
  message: { text: "What does the Standard plan cost?" },
  context: { summary: null, recentMessages: [] },
};

function fixture(outputs: unknown[], hits = 1) {
  const generate = vi.fn();
  for (const output of outputs)
    generate.mockResolvedValueOnce({ text: JSON.stringify(output) });
  const embed = vi.fn().mockResolvedValue({
    embeddings: [{ values: Array(embeddingDimensions).fill(0.1) }],
  });
  const query = vi.fn().mockResolvedValue({
    points: Array.from({ length: hits }, () => ({
      id: chunk.chunkId,
      score: 0.9,
      payload: { ...chunk, embeddingModel: "embedding" },
    })),
  });
  const orchestrator = createKnowledgeOrchestrator(
    environment,
    { generate, embed },
    {},
    { query } as never,
  );
  return { generate, orchestrator };
}

const claim = {
  text: "The Standard plan costs 100 rupees.",
  passageId: 1,
  quote: "Standard plan costs 100 rupees",
};

describe("knowledge source", () => {
  it("keeps heading paths and table headers and drops export noise", () => {
    const rows = Array.from(
      { length: 120 },
      (_, index) => "| Row " + index + " | " + "x".repeat(40) + " |",
    );
    const result = prepareKnowledge(
      [
        "![logo][image1]",
        "# **1\\.  About**",
        "Call \\+91.",
        "## Table",
        "| A | B |",
        "| :---- | :---- |",
        ...rows,
        "",
        "[image1]: <data:image/png;base64,AAAA>",
      ].join("\n"),
    );
    expect(result.chunks[0]).toMatchObject({
      headingPath: ["1. About"],
      text: "Call +91.",
    });
    const tables = result.chunks.slice(1);
    expect(tables.length).toBeGreaterThan(1);
    for (const { headingPath, text } of tables) {
      expect(headingPath).toEqual(["1. About", "Table"]);
      expect(text).toContain("| A | B |");
      expect(text).not.toContain("base64");
    }
  });
});

describe("grounded answers", () => {
  it("returns verified claims with their citation", async () => {
    const { orchestrator } = fixture([
      { claims: [claim] },
      { acceptedClaims: [1], answersWholeQuestion: true },
    ]);
    const answer = await generateConversationAnswer(orchestrator, input);
    expect(answer?.text).toBe(claim.text);
    expect(answer?.citations).toMatchObject([
      { chunkId: chunk.chunkId, excerpt: claim.quote },
    ]);
  });

  it("accepts quotes that differ only in table or emphasis markup", async () => {
    const { orchestrator } = fixture([
      {
        claims: [{ ...claim, quote: "| **Standard** plan costs 100 rupees |" }],
      },
      { acceptedClaims: [1], answersWholeQuestion: true },
    ]);
    const answer = await generateConversationAnswer(orchestrator, input);
    expect(answer?.text).toBe(claim.text);
  });

  it("accepts an abbreviated quote only within one table row", () => {
    const rows =
      "| Standard | Live classes | 100 rupees |\n| Plus | Placement | 250 rupees |";
    expect(containsQuote(rows, "Standard ... 100 rupees")).toBe(true);
    expect(containsQuote(rows, "Standard … 100 rupees")).toBe(true);
    expect(containsQuote(rows, "Standard ... 250 rupees")).toBe(false);
    expect(containsQuote(rows, "100 rupees ... Standard")).toBe(false);
    expect(containsQuote(rows, "Standard ... 5")).toBe(false);
    expect(containsQuote(rows, "...")).toBe(false);
  });

  it("drops claims whose quote is not in the evidence", async () => {
    const { orchestrator, generate } = fixture([
      { claims: [{ ...claim, quote: "costs 5 rupees" }] },
    ]);
    const answer = await generateConversationAnswer(orchestrator, input);
    expect(answer?.text).toContain("couldn't verify");
    expect(answer?.citations).toEqual([]);
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("says which part of a partly supported question is unverified", async () => {
    const { orchestrator } = fixture([
      { claims: [claim] },
      { acceptedClaims: [1], answersWholeQuestion: false },
    ]);
    const answer = await generateConversationAnswer(orchestrator, input);
    expect(answer?.text).toContain(claim.text);
    expect(answer?.text).toContain("couldn't verify the rest");
  });

  it("falls back without generation when nothing is relevant", async () => {
    const { orchestrator, generate } = fixture([], 0);
    const answer = await generateConversationAnswer(orchestrator, input);
    expect(answer?.text).toContain("couldn't verify");
    expect(generate).not.toHaveBeenCalled();
  });
});

describe("routing", () => {
  it.each([
    ["What are the fees?", false, "ADMISSIONS"],
    ["Show me jobs", false, "JOB_SEARCH"],
    ["Improve my resume", false, "RESUME"],
    ["Who founded Alumnx?", false, "COMPANY"],
    ["Which one suits me?", true, "JOB_SEARCH"],
    ["What is the weather?", false, "OTHER"],
  ])("classifies %s", (text, hasJobs, category) => {
    expect(classifyQuestion(text, hasJobs)).toBe(category);
  });

  it("answers company questions from knowledge even with jobs attached", async () => {
    const knowledge = { answer: vi.fn().mockResolvedValue(null) };
    const career = { answer: vi.fn().mockResolvedValue(null) };
    const orchestrator = createOrchestrator(knowledge, career);
    const jobIds = [randomUUID()];
    await generateConversationAnswer(orchestrator, {
      ...input,
      message: { text: "What are the fees?", jobIds },
    });
    expect(career.answer).not.toHaveBeenCalled();
    await generateConversationAnswer(orchestrator, {
      ...input,
      message: { text: "Compare these", jobIds },
    });
    expect(career.answer).toHaveBeenCalledTimes(1);
    expect(knowledge.answer).toHaveBeenCalledTimes(2);
  });
});

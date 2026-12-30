import type {
  EmbedContentParameters,
  EmbedContentResponse,
  GenerateContentParameters,
  GenerateContentResponse,
} from "@google/genai";
import { z } from "zod";

export interface KnowledgeModelContext {
  requestId: string;
  userId: string | null;
  conversationId: string | null;
  workflow: string;
  stage: string;
}

export interface KnowledgeModels {
  generate(
    context: KnowledgeModelContext,
    params: GenerateContentParameters,
  ): Promise<GenerateContentResponse>;
  embed(
    context: KnowledgeModelContext,
    params: EmbedContentParameters,
  ): Promise<EmbedContentResponse>;
}

export const embeddingDimensions = 768;
const embeddingValues = z.array(z.number()).length(embeddingDimensions);

export async function embedPassages(
  models: Pick<KnowledgeModels, "embed">,
  context: KnowledgeModelContext,
  model: string,
  inputs: readonly { text: string; title?: string }[],
  target: "query" | "document",
) {
  const textOnlyModel = model.endsWith("gemini-embedding-001");
  const texts = inputs.map(({ text, title }) => {
    if (textOnlyModel)
      return target === "document"
        ? title
          ? title + "\n\n" + text
          : text
        : text;
    return target === "query"
      ? "task: question answering | query: " + text
      : "title: " + (title || "none") + " | text: " + text;
  });

  const { embeddings } = await models.embed(context, {
    model,
    contents: textOnlyModel
      ? texts
      : texts.map((text) => ({ role: "user", parts: [{ text }] })),
    config: {
      outputDimensionality: embeddingDimensions,
      ...(textOnlyModel
        ? {
            taskType:
              target === "query" ? "RETRIEVAL_QUERY" : "RETRIEVAL_DOCUMENT",
          }
        : {}),
    },
  });

  if (embeddings?.length !== inputs.length)
    throw new Error(
      "Gemini returned an unexpected number of knowledge embeddings.",
    );
  return embeddings.map(({ values }) => embeddingValues.parse(values));
}

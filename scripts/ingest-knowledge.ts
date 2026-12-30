import { pathToFileURL } from "node:url";
import { createQdrant } from "../apps/api/src/config/clients.js";
import {
  readEnvironment,
  type Environment,
} from "../apps/api/src/config/env.js";
import { createMeteredGemini } from "../apps/api/src/modules/analytics/metered-gemini.js";
import { indexKnowledge } from "../apps/api/src/modules/knowledge/index.js";
import type { KnowledgeModels } from "../apps/api/src/modules/knowledge/models.js";
import { fetchOfficialKnowledgeMarkdown } from "../apps/api/src/modules/knowledge/source.js";

export async function ingestKnowledge(
  env: Environment,
  models: Pick<KnowledgeModels, "embed">,
) {
  if (!env.GEMINI_EMBEDDING_MODEL)
    throw new Error("The Gemini embedding model is not configured.");
  const markdown = await fetchOfficialKnowledgeMarkdown();
  return indexKnowledge({
    markdown,
    alias: env.QDRANT_COLLECTION,
    embeddingModel: env.GEMINI_EMBEDDING_MODEL,
    models,
    qdrant: createQdrant(env),
  });
}

const entryPath = process.argv[1];
if (entryPath && import.meta.url === pathToFileURL(entryPath).href) {
  const env = readEnvironment();
  const result = await ingestKnowledge(env, createMeteredGemini(env));
  console.info(JSON.stringify(result));
}

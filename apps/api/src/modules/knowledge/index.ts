import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import type { QdrantClient } from "@qdrant/js-client-rest";
import { z } from "zod";
import {
  embedPassages,
  embeddingDimensions,
  type KnowledgeModels,
} from "./models.js";
import {
  knowledgeChunkSchema,
  knowledgeFingerprint,
  prepareKnowledge,
  type KnowledgeChunk,
} from "./source.js";

export type KnowledgeIndexWriter = Pick<
  QdrantClient,
  | "collectionExists"
  | "createCollection"
  | "upsert"
  | "getCollection"
  | "count"
  | "retrieve"
  | "getAliases"
  | "updateCollectionAliases"
>;
export type KnowledgeIndexReader = Pick<QdrantClient, "query">;

const indexedChunk = knowledgeChunkSchema.extend({
  embeddingModel: z.string().min(1),
});
const segmentSize = 12;
const indexRevision = "markdown-2";
const aliasName = z.string().regex(/^[\w-]{1,160}$/);

export async function indexKnowledge({
  markdown,
  alias,
  embeddingModel,
  models,
  qdrant,
}: {
  markdown: string;
  alias: string;
  embeddingModel: string;
  models: Pick<KnowledgeModels, "embed">;
  qdrant: KnowledgeIndexWriter;
}) {
  aliasName.parse(alias);
  const { version, chunks } = prepareKnowledge(markdown);
  const indexKey = knowledgeFingerprint(
    JSON.stringify([
      version,
      embeddingModel,
      embeddingDimensions,
      indexRevision,
    ]),
  );
  const activeCollection = alias + "_" + indexKey.slice(0, 20);
  const targetForAlias = async () =>
    (await qdrant.getAliases()).aliases.find(
      ({ alias_name }) => alias_name === alias,
    )?.collection_name;
  const existingTarget = await targetForAlias();
  if (!existingTarget && (await qdrant.collectionExists(alias)).exists) {
    throw new Error(
      "The knowledge alias name is in use by a physical Qdrant collection.",
    );
  }

  const expectedById = new Map(
    chunks.map((chunk) => [chunk.chunkId, { ...chunk, embeddingModel }]),
  );
  const context = {
    requestId: randomUUID(),
    userId: null,
    conversationId: null,
    workflow: "KNOWLEDGE",
    stage: "INDEX_EMBEDDING",
  };

  if (!(await qdrant.collectionExists(activeCollection)).exists) {
    try {
      await qdrant.createCollection(activeCollection, {
        vectors: { size: embeddingDimensions, distance: "Cosine" },
      });
    } catch (error) {
      if (!(await qdrant.collectionExists(activeCollection)).exists)
        throw error;
    }
  }

  const collection = await qdrant.getCollection(activeCollection);
  const vectors = collection.config.params.vectors;
  if (
    !vectors ||
    vectors.size !== embeddingDimensions ||
    vectors.distance !== "Cosine"
  ) {
    throw new Error(
      "The staged knowledge collection has an incompatible vector configuration.",
    );
  }

  for (let offset = 0; offset < chunks.length; offset += segmentSize) {
    const segment = chunks.slice(offset, offset + segmentSize);
    const ids = segment.map(({ chunkId }) => chunkId);
    const saved = await qdrant.retrieve(activeCollection, {
      ids,
      with_payload: true,
    });
    const validIds = new Set(
      saved.flatMap(({ id, payload }) => {
        const parsed = indexedChunk.safeParse(payload);
        const expected = expectedById.get(String(id));
        return parsed.success &&
          expected &&
          JSON.stringify(parsed.data) === JSON.stringify(expected)
          ? [String(id)]
          : [];
      }),
    );
    const required = segment.filter(({ chunkId }) => !validIds.has(chunkId));

    if (required.length) {
      if (existingTarget === activeCollection) {
        throw new Error(
          "The active knowledge collection failed payload validation.",
        );
      }
      const embeddings = await embedPassages(
        models,
        context,
        embeddingModel,
        required.map(({ text, headingPath }) => ({
          text,
          title: headingPath.join(" / "),
        })),
        "document",
      );
      await qdrant.upsert(activeCollection, {
        wait: true,
        points: required.map((chunk, index) => ({
          id: chunk.chunkId,
          vector: embeddings[index]!,
          payload: { ...chunk, embeddingModel },
        })),
      });
    }
  }

  const { count } = await qdrant.count(activeCollection, { exact: true });
  if (count !== chunks.length)
    throw new Error(
      "The staged knowledge collection failed the completeness check.",
    );

  for (let offset = 0; offset < chunks.length; offset += segmentSize) {
    const segment = chunks.slice(offset, offset + segmentSize);
    const saved = await qdrant.retrieve(activeCollection, {
      ids: segment.map(({ chunkId }) => chunkId),
      with_payload: true,
      with_vector: true,
    });
    if (
      saved.length !== segment.length ||
      saved.some(({ id, payload, vector }) => {
        const parsed = indexedChunk.safeParse(payload);
        const expected = expectedById.get(String(id));
        return (
          !parsed.success ||
          !expected ||
          JSON.stringify(parsed.data) !== JSON.stringify(expected) ||
          !Array.isArray(vector) ||
          vector.length !== embeddingDimensions ||
          !vector.some((value) => value !== 0)
        );
      })
    ) {
      throw new Error(
        "The staged knowledge collection failed payload or vector validation.",
      );
    }
  }

  const currentTarget = await targetForAlias();
  if (currentTarget !== activeCollection) {
    await qdrant.updateCollectionAliases({
      actions: [
        ...(currentTarget ? [{ delete_alias: { alias_name: alias } }] : []),
        {
          create_alias: {
            alias_name: alias,
            collection_name: activeCollection,
          },
        },
      ],
    });
    if ((await targetForAlias()) !== activeCollection) {
      throw new Error("The knowledge alias activation could not be verified.");
    }
  }

  return {
    version,
    chunks: chunks.length,
    activeCollection,
    alreadyActive: existingTarget === activeCollection,
  };
}

export async function retrieveKnowledge(
  qdrant: KnowledgeIndexReader,
  alias: string,
  model: string,
  vectors: number[][],
  { topK, scoreThreshold }: { topK: number; scoreThreshold: number },
) {
  const search = (query: number[]) =>
    qdrant.query(alias, {
      query,
      with_payload: true,
      limit: topK,
      score_threshold: scoreThreshold,
    });
  // Searches are safe to repeat. The waits outlast short DNS failures, and the deadline stops
  // an index that hangs from using every attempt.
  async function searchWithRetry(query: number[]) {
    const deadline = performance.now() + 5000;
    for (const delay of [400, 1200, 3000]) {
      try {
        return await search(query);
      } catch (error) {
        if (performance.now() + delay > deadline) throw error;
        await wait(delay);
      }
    }
    return search(query);
  }
  const responses = await Promise.all(vectors.map(searchWithRetry));

  const found = new Map<string, KnowledgeChunk>();
  // Take the first hit for each subquery before considering each subquery's second hit.
  for (let rank = 0; rank < topK && found.size < topK; rank++) {
    for (const { points } of responses) {
      const point = points[rank];
      if (!point || point.score < scoreThreshold) continue;
      const parsed = indexedChunk.safeParse(point.payload);
      if (
        !parsed.success ||
        parsed.data.embeddingModel !== model ||
        parsed.data.chunkId !== String(point.id)
      )
        continue;
      found.set(parsed.data.chunkId, parsed.data);
      if (found.size === topK) break;
    }
  }
  return [...found.values()];
}

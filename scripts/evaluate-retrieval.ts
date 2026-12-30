// Measures retrieval against labelled questions to choose topK and scoreThreshold in answer.ts.
// Uses the active index and one embedding request. No answers are generated.
import { createQdrant } from "../apps/api/src/config/clients.js";
import { readEnvironment } from "../apps/api/src/config/env.js";
import { createMeteredGemini } from "../apps/api/src/modules/analytics/metered-gemini.js";
import { retrieveKnowledge } from "../apps/api/src/modules/knowledge/index.js";
import { embedPassages } from "../apps/api/src/modules/knowledge/models.js";

// Text the retrieved passages must contain, or null when the document has no answer.
const cases: [question: string, evidence: string | null][] = [
  ["Who founded Alumnx AI Labs?", "Vijender"],
  ["How much is the AI FDE Accelerator Standard plan?", "20,060"],
  ["What does the plan with placement support cost?", "25,000"],
  ["What is the price of the Personalised AI Mentorship?", "1,25,000"],
  ["Where is the Alumnx office?", "Kondapur"],
  ["Who is the mentorship program for?", "CXO"],
  ["What do the top two in the FDE Talent Hunt win?", "internship"],
  ["How many leaders are in a mentorship cohort?", "5 leaders"],
  ["How long is the accelerator?", "week"],
  ["Is GST included in the course fee?", "GST"],
  ["What was the company's revenue in 2025?", null],
  ["What is the refund policy when a visa is rejected?", null],
  ["Who won the 2022 football World Cup?", null],
  ["How do I bake sourdough bread?", null],
  ["What is the weather in Paris tomorrow?", null],
  ["Which bank gives Alumnx its loans?", null],
];

const env = readEnvironment();
const model = env.GEMINI_EMBEDDING_MODEL!;
const requestId = crypto.randomUUID();
const vectors = await embedPassages(
  createMeteredGemini(env),
  {
    requestId,
    userId: null,
    conversationId: null,
    workflow: "EVALUATION",
    stage: "QUERY_EMBEDDING",
  },
  model,
  cases.map(([text]) => ({ text })),
  "query",
);

const qdrant = createQdrant(env);
const scored = await Promise.all(
  cases.map(async ([question, evidence], index) => {
    const { points } = await qdrant.query(env.QDRANT_COLLECTION, {
      query: vectors[index]!,
      limit: 20,
      with_payload: true,
    });
    const rank = evidence
      ? points.findIndex(({ payload }) =>
          JSON.stringify(payload).includes(evidence),
        )
      : -1;
    return {
      question,
      evidence,
      rank: rank + 1 || null,
      evidenceScore: points[rank]?.score ?? null,
      best: points[0]?.score ?? 0,
    };
  }),
);
console.table(
  scored.map(({ question, rank, evidenceScore, best }) => ({
    question,
    rank,
    evidenceScore: evidenceScore?.toFixed(3),
    best: best.toFixed(3),
  })),
);

const answerable = cases.flatMap(([, evidence], index) =>
  evidence ? [{ evidence, vector: vectors[index]! }] : [],
);
const unanswerable = scored.filter(({ evidence }) => !evidence);
const rows = [];
for (const topK of [3, 5, 8, 12])
  for (const scoreThreshold of [0.35, 0.45, 0.55, 0.65]) {
    const results = await Promise.all(
      answerable.map(({ vector }) =>
        retrieveKnowledge(qdrant, env.QDRANT_COLLECTION, model, [vector], {
          topK,
          scoreThreshold,
        }),
      ),
    );
    rows.push({
      topK,
      scoreThreshold,
      evidenceFound:
        results.filter((passages, index) =>
          JSON.stringify(passages).includes(answerable[index]!.evidence),
        ).length +
        "/" +
        answerable.length,
      averagePassages: (
        results.reduce((sum, passages) => sum + passages.length, 0) /
        results.length
      ).toFixed(1),
      unanswerableStoppedEarly:
        unanswerable.filter(({ best }) => best < scoreThreshold).length +
        "/" +
        unanswerable.length,
    });
  }
console.table(rows);

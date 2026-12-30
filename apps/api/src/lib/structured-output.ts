import { z } from "zod";
import type {
  MeteredGemini,
  ModelUsageContext,
} from "../modules/analytics/metered-gemini.js";

// Returns null when the model output is missing or fails validation.
export async function structuredOutput<Schema extends z.ZodType>({
  models,
  context,
  model,
  schema,
  instructions,
  data,
}: {
  models: Pick<MeteredGemini, "generate">;
  context: ModelUsageContext;
  model: string;
  schema: Schema;
  instructions: string;
  data: unknown;
}): Promise<z.infer<Schema> | null> {
  const responseSchema = z.toJSONSchema(schema, {
    target: "draft-07",
    io: "input",
  });
  delete responseSchema.$schema;
  const result = await models.generate(context, {
    model,
    contents: JSON.stringify(data),
    config: {
      systemInstruction: instructions,
      responseMimeType: "application/json",
      responseJsonSchema: responseSchema,
      maxOutputTokens: 4096,
    },
  });
  if (!result.text) return null;
  try {
    const parsed = schema.safeParse(JSON.parse(result.text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

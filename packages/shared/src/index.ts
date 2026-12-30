import { z } from "zod";

export const id = z.uuid();
export const timestamp = z.iso.datetime({ offset: true });
export const role = z.enum(["USER", "STAFF", "ADMIN"]);
export const accountStatus = z.enum(["ACTIVE", "SUSPENDED"]);
export const healthResponse = z.strictObject({ status: z.literal("ok") });
export const apiError = z.object({
  error: z.object({ code: z.string(), message: z.string(), requestId: id }),
});

const shortText = z.string().trim().min(1).max(160);
const textList = z.array(shortText).max(100);

export const profile = z.object({
  id,
  displayName: shortText.nullable(),
  role,
  status: accountStatus,
});

export const conversation = z.object({
  id,
  title: shortText,
  createdAt: timestamp,
  updatedAt: timestamp,
});
export const createConversation = z.strictObject({
  title: shortText.optional(),
});
export const sendMessage = z.strictObject({
  text: z.string().trim().min(1).max(8000),
  jobIds: z.array(id).max(10).optional(),
});

export const feedbackRating = z.enum(["HAPPY", "NEUTRAL", "NOT_HAPPY"]);
export const submitFeedback = z.strictObject({ rating: feedbackRating });

export const citation = z.object({
  chunkId: z.string().min(1),
  headingPath: z.array(shortText),
  sourceUrl: z.url({ protocol: /^https$/ }),
  documentVersion: z.string().min(1),
  excerpt: z.string().min(1),
});
export const message = z.object({
  id,
  conversationId: id,
  author: z.enum(["USER", "ASSISTANT"]),
  text: z.string().min(1),
  citations: z.array(citation),
  feedback: feedbackRating.nullable().default(null),
  createdAt: timestamp,
});

export const resumeMediaType = z.enum([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);
export const resumeProfile = z.strictObject({
  skills: textList,
  experience: textList,
  education: textList,
  qualifications: textList,
  projects: textList,
});
export const resume = z.object({
  id,
  filename: z.string().min(1).max(255),
  status: z.enum(["PROCESSING", "READY", "FAILED"]),
  profile: resumeProfile.nullable(),
  createdAt: timestamp,
});
export const jobPreferences = z.strictObject({
  role: shortText.optional(),
  location: shortText.optional(),
  workMode: shortText.optional(),
  workEnvironment: shortText.optional(),
  technologies: textList.optional(),
});
export const findJobs = z.strictObject({
  resumeId: id,
  preferences: jobPreferences.optional(),
});
export const job = z.object({
  id,
  company: shortText.nullable(),
  title: shortText,
  description: z.string().min(1).nullable(),
  location: z.string().nullable(),
  compensation: z.string().nullable(),
  sourceUrl: z.url({ protocol: /^https?$/ }).nullable(),
  sourceTimestamp: timestamp,
  matchedSkills: textList,
  missingSkills: textList,
  explanation: z.string().min(1),
  objectiveScore: z.number().min(0).max(100).nullable(),
  preferenceScore: z.number().min(0).max(100).nullable(),
  breakdown: z.record(z.string(), z.number().min(0).max(100).nullable()),
  label: z.enum(["STRONG_MATCH", "POSSIBLE_MATCH", "STRETCH_ROLE", "UNKNOWN"]),
});
export const jobSearch = z.object({
  id,
  resumeId: id,
  createdAt: timestamp,
  jobs: z.array(job),
});

export const sentiment = z.enum(["POSITIVE", "NEUTRAL", "NEGATIVE", "UNKNOWN"]);
export const questionCategory = z.enum([
  "COMPANY",
  "ADMISSIONS",
  "RESUME",
  "JOB_SEARCH",
  "CAREER",
  "OTHER",
]);
export const dateFilter = z
  .strictObject({
    from: z.iso.date(),
    to: z.iso.date(),
  })
  .refine(({ from, to }) => from <= to, {
    path: ["to"],
    message: "End date must be on or after start date",
  });

const count = z.number().int().nonnegative();
export const usageTotals = z.object({
  inputTokens: count.nullable(),
  outputTokens: count.nullable(),
  totalTokens: count.nullable(),
  estimatedCostUsd: z.number().nonnegative().nullable(),
  calls: count,
  missingUsageCalls: count,
});
export const conversationUsage = z.object({
  conversation: usageTotals,
  queries: z.array(z.object({ messageId: id, usage: usageTotals })),
  // messageId is null for work outside a question, such as reading a resume.
  stages: z.array(
    z.object({
      messageId: id.nullable(),
      stage: shortText,
      usage: usageTotals,
    }),
  ),
});
export const usageEvent = z.strictObject({
  requestId: id,
  callId: id,
  userId: id.nullable(),
  conversationId: id.nullable(),
  messageId: id.nullable(),
  workflow: shortText,
  stage: shortText,
  model: shortText,
  inputTokens: count.nullable(),
  outputTokens: count.nullable(),
  totalTokens: count.nullable(),
  estimatedCostUsd: z.number().nonnegative().nullable(),
  pricingVersion: shortText.nullable(),
  durationMs: count,
  success: z.boolean(),
  createdAt: timestamp,
});
export const auditEvent = z.strictObject({
  requestId: id,
  actorId: id.nullable(),
  targetId: id.nullable(),
  action: shortText,
  detail: z.string().max(500).nullable().default(null),
  success: z.boolean(),
  createdAt: timestamp,
});
export const analytics = z.object({
  conversations: count,
  queries: count,
  usage: usageTotals,
  categories: z.partialRecord(questionCategory, count),
  feedback: z.partialRecord(feedbackRating, count),
  unratedResponses: count,
  inferredSentiment: z.partialRecord(sentiment, count),
  trends: z.array(z.object({ date: z.iso.date(), usage: usageTotals })),
  performance: z.object({
    averageMs: z.number().nonnegative().nullable(),
    p95Ms: z.number().nonnegative().nullable(),
    failedCalls: count,
  }),
  recentActivity: z.array(
    z.object({
      conversationId: id,
      owner: z.string(),
      queries: count,
      lastActiveAt: timestamp,
    }),
  ),
});

export const usageBreakdownQuery = z.strictObject({
  from: z.iso.date(),
  to: z.iso.date(),
  by: z.enum(["USER", "CONVERSATION"]).default("USER"),
});
// Rows are ordered by total tokens, highest first, and limited to 100.
export const usageBreakdown = z.array(
  z.object({ id, owner: z.string(), queries: count, usage: usageTotals }),
);

export const managedAccount = profile.extend({
  email: z.string().nullable(),
  createdAt: timestamp,
});
export const changeAccountStatus = z.strictObject({
  status: accountStatus,
  reason: z.string().trim().min(1).max(500),
});
export const recommendModeration = z.strictObject({
  action: z.enum(["SUSPEND", "RESTORE"]),
  reason: z.string().trim().min(1).max(500),
});
export const auditEntry = z.object({
  id,
  actor: z.string().nullable(),
  target: z.string().nullable(),
  targetId: id.nullable(),
  action: shortText,
  detail: z.string().nullable(),
  success: z.boolean(),
  createdAt: timestamp,
});

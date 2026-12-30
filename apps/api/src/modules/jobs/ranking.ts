import type { job, jobPreferences, resumeProfile } from "@alumnx/shared";
import type { z } from "zod";

export interface JobRequirements {
  skills?: readonly string[];
  experience?: readonly string[];
  qualifications?: readonly string[];
  projects?: readonly string[];
}

export type JobCandidate = Pick<
  z.infer<typeof job>,
  | "id"
  | "company"
  | "title"
  | "description"
  | "location"
  | "compensation"
  | "sourceUrl"
  | "sourceTimestamp"
> & {
  requirements: JobRequirements;
  workMode?: string;
  workEnvironment?: string;
  technologies?: readonly string[];
};

export type RankJobs = (
  profile: z.infer<typeof resumeProfile>,
  jobs: readonly JobCandidate[],
  preferences?: z.infer<typeof jobPreferences>,
) => z.infer<typeof job>[];

// Skills carry most of the weight because listings rarely state the other criteria.
export const fitWeights = {
  skills: 0.6,
  experience: 0.2,
  qualifications: 0.1,
  projects: 0.1,
};
export const preferenceInfluence = 0.2;
export const labelThresholds = { strong: 75, possible: 45 };

function normalize(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .replace(/(?<=\w)\.js$/, "")
    .replace(/(?<=[a-z]{2})s$/, "");
}

function includesEvidence(evidence: readonly string[], criterion: string) {
  const query = normalize(criterion);
  if (!query) return false;
  if (evidence.some((entry) => normalize(entry) === query)) return true;
  const literal = criterion
    .trim()
    .toLowerCase()
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const boundary = "[^\\p{L}\\p{N}+#]";
  const pattern = new RegExp(
    "(?:^|" + boundary + ")" + literal + "s?(?:$|" + boundary + ")",
    "u",
  );
  return evidence.some((entry) => pattern.test(entry.toLowerCase()));
}

function evaluate(
  requirements: readonly string[] | undefined,
  evidence: readonly string[],
) {
  const unique = [
    ...new Map(
      (requirements ?? []).map((item) => [normalize(item), item]),
    ).values(),
  ];
  if (!unique.length || !evidence.length)
    return { score: null, matched: [], notEvidenced: [] };
  const matched = unique.filter((item) => includesEvidence(evidence, item));
  return {
    score: Math.round((100 * matched.length) / unique.length),
    matched,
    notEvidenced: unique.filter((item) => !matched.includes(item)),
  };
}

function requiredYears(requirements: readonly string[] | undefined) {
  const text = requirements?.join(" ") ?? "";
  if (/\bfreshers?\b/i.test(text)) return 0;
  const years = /(\d+)\s*(?:\+|-|–|to|years?|yrs?)/i.exec(text)?.[1];
  return years === undefined ? null : Number(years);
}

// Counts only durations the resume states outright. Overlapping roles take the longest value.
function statedYears(experience: readonly string[]) {
  const durations = experience.flatMap((entry) => [
    ...[...entry.matchAll(/(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)/gi)].map(
      (match) => Number(match[1]),
    ),
    ...[
      ...entry.matchAll(/\b((?:19|20)\d{2})\b[^\d]{1,20}\b((?:19|20)\d{2})\b/g),
    ].map((match) => Math.max(0, Number(match[2]) - Number(match[1]))),
  ]);
  return durations.length ? Math.max(...durations) : null;
}

function experienceScore(
  requirements: readonly string[] | undefined,
  experience: readonly string[],
) {
  const required = requiredYears(requirements);
  if (required === null) return null;
  if (required === 0) return 100;
  const stated = statedYears(experience);
  return stated === null
    ? null
    : Math.round(100 * Math.min(1, stated / required));
}

function weightedFit(
  breakdown: Record<keyof typeof fitWeights, number | null>,
) {
  // Without comparable skills the remaining criteria say too little about fit.
  if (breakdown.skills === null) return null;
  let total = 0;
  let weight = 0;
  for (const [name, share] of Object.entries(fitWeights)) {
    const score = breakdown[name as keyof typeof fitWeights];
    if (score === null) continue;
    total += score * share;
    weight += share;
  }
  return Math.round(total / weight);
}

function average(values: readonly (number | null)[]) {
  const known = values.filter((value) => value !== null);
  return known.length
    ? Math.round(known.reduce((sum, value) => sum + value, 0) / known.length)
    : null;
}

function preferredValue(
  preferred: string | undefined,
  actual: string | null | undefined,
) {
  if (!preferred || !actual) return null;
  return includesEvidence([actual], preferred) ? 100 : 0;
}

function fitLabel(score: number | null): z.infer<typeof job>["label"] {
  if (score === null) return "UNKNOWN";
  if (score >= labelThresholds.strong) return "STRONG_MATCH";
  return score >= labelThresholds.possible ? "POSSIBLE_MATCH" : "STRETCH_ROLE";
}

function rankingScore({
  objectiveScore,
  preferenceScore,
}: Pick<z.infer<typeof job>, "objectiveScore" | "preferenceScore">) {
  if (objectiveScore === null) return -1;
  return (
    (1 - preferenceInfluence) * objectiveScore +
    preferenceInfluence * (preferenceScore ?? objectiveScore)
  );
}

export const rankJobs: RankJobs = (profile, candidates, preferences = {}) =>
  candidates
    .map((candidate) => {
      const {
        requirements,
        workMode,
        workEnvironment,
        technologies,
        ...listing
      } = candidate;
      const skills = evaluate(requirements.skills, [
        ...profile.skills,
        ...profile.projects,
        ...profile.experience,
      ]);
      const breakdown = {
        skills: skills.score,
        experience: experienceScore(
          requirements.experience,
          profile.experience,
        ),
        qualifications: evaluate(requirements.qualifications, [
          ...profile.qualifications,
          ...profile.education,
        ]).score,
        projects: evaluate(requirements.projects, profile.projects).score,
      };
      const objectiveScore = weightedFit(breakdown);
      const explanation =
        objectiveScore === null
          ? "The listing or resume did not provide enough comparable skills to score the fit."
          : [
              skills.matched.length
                ? "Your resume shows " + skills.matched.join(", ") + "."
                : "None of the listed skills appear in your resume.",
              skills.notEvidenced.length
                ? "It does not mention " + skills.notEvidenced.join(", ") + "."
                : "",
              requirements.experience?.length
                ? "The listing asks for " +
                  requirements.experience.join(", ") +
                  " experience."
                : "",
            ]
              .filter(Boolean)
              .join(" ");
      return {
        ...listing,
        matchedSkills: skills.matched,
        missingSkills: skills.notEvidenced,
        explanation,
        objectiveScore,
        preferenceScore: average([
          preferredValue(preferences.role, candidate.title),
          preferredValue(preferences.location, candidate.location),
          preferredValue(preferences.workMode, workMode),
          preferredValue(preferences.workEnvironment, workEnvironment),
          evaluate(preferences.technologies, technologies ?? []).score,
        ]),
        breakdown,
        label: fitLabel(objectiveScore),
      };
    })
    .sort((left, right) => rankingScore(right) - rankingScore(left));

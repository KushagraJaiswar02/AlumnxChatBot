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

function normalize(value: string) {
  return value.toLowerCase().trim().replace(/\s+/g, " ");
}

function includesEvidence(evidence: readonly string[], criterion: string) {
  const query = normalize(criterion);
  if (!query) return false;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const boundary = "[^\\p{L}\\p{N}+#]";
  const pattern = new RegExp(
    "(?:^|" + boundary + ")" + escaped + "(?:$|" + boundary + ")",
    "u",
  );
  return evidence.some((entry) => pattern.test(normalize(entry)));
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
  if (!unique.length || !evidence.length) {
    return { score: null, matched: [], notEvidenced: [] };
  }
  const matched = unique.filter((item) => includesEvidence(evidence, item));
  const notEvidenced = unique.filter(
    (item) => !includesEvidence(evidence, item),
  );
  return {
    score: Math.round((100 * matched.length) / unique.length),
    matched,
    notEvidenced,
  };
}

function average(values: readonly (number | null)[]) {
  const known = values.filter((value) => value !== null);
  return known.length
    ? Math.round(
        known.reduce((total, value) => total + value, 0) / known.length,
      )
    : null;
}

function preferredValue(
  preferred: string | undefined,
  actual: string | null | undefined,
) {
  return preferred && actual
    ? includesEvidence([actual], preferred)
      ? 100
      : 0
    : null;
}

export const rankJobs: RankJobs = (profile, candidates, preferences) =>
  candidates
    .map((candidate) => {
      const skills = evaluate(candidate.requirements.skills, profile.skills);
      const breakdown = {
        skills: skills.score,
        experience: evaluate(
          candidate.requirements.experience,
          profile.experience,
        ).score,
        qualifications: evaluate(candidate.requirements.qualifications, [
          ...profile.qualifications,
          ...profile.education,
        ]).score,
        projects: evaluate(candidate.requirements.projects, profile.projects)
          .score,
      };
      const objectiveScore = average(Object.values(breakdown));
      const preferenceScore = preferences
        ? average([
            preferredValue(preferences.role, candidate.title),
            preferredValue(preferences.location, candidate.location),
            preferredValue(preferences.workMode, candidate.workMode),
            preferredValue(
              preferences.workEnvironment,
              candidate.workEnvironment,
            ),
            evaluate(preferences.technologies, candidate.technologies ?? [])
              .score,
          ])
        : null;
      const explanation =
        objectiveScore === null
          ? "The listing or resume did not provide enough comparable evidence to score the fit."
          : [
              "Objective fit is the average of the criteria with evidence on both sides.",
              skills.matched.length
                ? "Evidenced skills: " + skills.matched.join(", ") + "."
                : "",
              skills.notEvidenced.length
                ? "Skills not evidenced in the resume: " +
                  skills.notEvidenced.join(", ") +
                  "."
                : "",
            ]
              .filter(Boolean)
              .join(" ");
      const label =
        objectiveScore === null
          ? "UNKNOWN"
          : objectiveScore >= 75
            ? "STRONG_MATCH"
            : objectiveScore >= 45
              ? "POSSIBLE_MATCH"
              : "STRETCH_ROLE";
      const {
        id,
        company,
        title,
        description,
        location,
        compensation,
        sourceUrl,
        sourceTimestamp,
      } = candidate;

      return {
        id,
        company,
        title,
        description,
        location,
        compensation,
        sourceUrl,
        sourceTimestamp,
        matchedSkills: skills.matched,
        missingSkills: skills.notEvidenced,
        explanation,
        objectiveScore,
        preferenceScore,
        breakdown,
        label,
      } satisfies z.infer<typeof job>;
    })
    .sort((left, right) => {
      const fit = (entry: typeof left) =>
        entry.objectiveScore === null
          ? -1
          : 0.8 * entry.objectiveScore +
            0.2 * (entry.preferenceScore ?? entry.objectiveScore);
      return (
        fit(right) - fit(left) ||
        (right.preferenceScore ?? -1) - (left.preferenceScore ?? -1)
      );
    });

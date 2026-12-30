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

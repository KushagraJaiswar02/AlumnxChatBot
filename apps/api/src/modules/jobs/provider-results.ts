import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { JobCandidate } from "./ranking.js";

const maxResultCharacters = 100_000;
const resultBlocks = z
  .array(
    z.object({
      type: z.literal("text"),
      text: z.string().max(maxResultCharacters),
    }),
  )
  .max(20);
const listingPattern = /^\s*\d+[.)]\s+\*\*(.+?)\*\*(?:\s+at\s+(.+))?\s*$/gm;
const fieldPattern = /(?:^|\s+\|\s+)(Mode|Location|Experience|Skills):\s*/gi;

export interface NormalizedJob {
  sourceKey: string;
  candidate: JobCandidate;
}

function tidy(value: string | undefined, max = 160) {
  return value?.trim().slice(0, max) || undefined;
}

function sourceLink(value: string | undefined) {
  try {
    const url = new URL(value?.trim() ?? "");
    return ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

function metadata(lines: string[]) {
  const fields = new Map<string, string>();
  for (const line of lines) {
    const tags = [...line.matchAll(fieldPattern)];
    for (const [index, tag] of tags.entries()) {
      if (!tag[1]) continue;
      const value = tidy(
        line.slice(tag.index + tag[0].length, tags[index + 1]?.index),
        2000,
      );
      if (value) fields.set(tag[1].toLowerCase(), value);
    }
  }
  return fields;
}

export function normalizeJobsSearchResult(
  content: unknown,
  observedAt: string,
): NormalizedJob[] {
  const parsed = resultBlocks.safeParse(content);
  if (!parsed.success)
    throw new Error("Alumnx Jobs returned an unreadable result.");
  const response = parsed.data
    .map(({ text }) => text)
    .join("\n")
    .trim();
  if (response.length > maxResultCharacters)
    throw new Error("Alumnx Jobs returned an oversized result.");
  const listings = [...response.matchAll(listingPattern)];
  if (!listings.length) {
    if (
      /^no (?:active |matching |relevant )*jobs (?:were )?found\b/i.test(
        response,
      )
    )
      return [];
    throw new Error("Alumnx Jobs returned an unrecognized listing format.");
  }

  const seen = new Map<string, NormalizedJob>();
  for (const [index, listing] of listings.entries()) {
    const title = tidy(listing[1]);
    if (!title) continue;
    const company = tidy(listing[2]) ?? null;
    const lines = response
      .slice(listing.index + listing[0].length, listings[index + 1]?.index)
      .split(/\r?\n/)
      .map((line) => line.trim());
    const fields = metadata(lines);
    const location = tidy(fields.get("location"), 300) ?? null;
    const sourceUrl = sourceLink(
      lines
        .find((line) => /^Apply:\s*/i.test(line))
        ?.replace(/^Apply:\s*/i, ""),
    );
    const sourceKey =
      sourceUrl ?? JSON.stringify([title, company, location]).toLowerCase();
    if (seen.has(sourceKey)) continue;
    const skills = fields
      .get("skills")
      ?.split(",")
      .flatMap((value) => {
        const skill = tidy(value);
        return skill ? [skill] : [];
      })
      .slice(0, 50);
    const experience = tidy(fields.get("experience"));
    seen.set(sourceKey, {
      sourceKey,
      candidate: {
        id: randomUUID(),
        title,
        company,
        location,
        description: null,
        compensation: null,
        sourceUrl,
        sourceTimestamp: observedAt,
        workMode: tidy(fields.get("mode")),
        technologies: skills,
        requirements: {
          skills,
          experience: experience ? [experience] : undefined,
        },
      },
    });
    if (seen.size === 50) break;
  }
  if (!seen.size)
    throw new Error("Alumnx Jobs returned an unrecognized listing format.");
  return [...seen.values()];
}

function known<Value>(first: Value, second: Value) {
  return first ?? second;
}

// The two searches expose different fields for the same listing, so combine what each one knows.
export function mergeJobs(groups: NormalizedJob[][]): NormalizedJob[] {
  const merged = new Map<string, NormalizedJob>();
  for (const { sourceKey, candidate } of groups.flat()) {
    const saved = merged.get(sourceKey)?.candidate;
    merged.set(sourceKey, {
      sourceKey,
      candidate: saved
        ? {
            ...saved,
            company: known(saved.company, candidate.company),
            location: known(saved.location, candidate.location),
            workMode: known(saved.workMode, candidate.workMode),
            technologies: known(saved.technologies, candidate.technologies),
            requirements: {
              skills: known(
                saved.requirements.skills,
                candidate.requirements.skills,
              ),
              experience: known(
                saved.requirements.experience,
                candidate.requirements.experience,
              ),
            },
          }
        : candidate,
    });
  }
  return [...merged.values()];
}

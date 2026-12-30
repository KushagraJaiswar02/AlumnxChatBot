import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  mergeJobs,
  normalizeJobsSearchResult,
} from "../apps/api/src/modules/jobs/provider-results.js";
import { readListingPage } from "../apps/api/src/modules/jobs/listing-page.js";
import { runJobsSearch } from "../apps/api/src/modules/jobs/mcp.js";
import {
  rankJobs,
  type JobCandidate,
} from "../apps/api/src/modules/jobs/ranking.js";
import { searchText } from "../apps/api/src/modules/jobs/router.js";
import { createCareerAdvisor } from "../apps/api/src/modules/jobs/advisor.js";
import { validateResumeUpload } from "../apps/api/src/modules/resumes/document.js";
import { resumeExtractor } from "../apps/api/src/modules/resumes/extract.js";

const observedAt = "2026-12-30T00:00:00.000Z";
const profile = {
  skills: ["Python", "React.js", "LLM"],
  experience: ["Engineer, Example Labs, 2022 to 2024"],
  education: [],
  qualifications: [],
  projects: ["Chatbot using vector databases"],
};

function text(value: string) {
  return [{ type: "text", text: value }];
}

function candidate(values: Partial<JobCandidate>): JobCandidate {
  return {
    id: randomUUID(),
    company: null,
    title: "AI Engineer",
    description: null,
    location: null,
    compensation: null,
    sourceUrl: null,
    sourceTimestamp: observedAt,
    requirements: {},
    ...values,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("job results", () => {
  const byResume = text(
    "Here are jobs:\n\n1. **AI Engineer** at Example Co\n   Experience: 0-3 yrs | Location: Hyderabad, India | Skills: Python, SQL\n   Apply: https://alumnx.com/jobs/abc\n\n2. **AI Engineer** at Example Co\n   Apply: https://alumnx.com/jobs/abc",
  );
  const byKeyword = text(
    "1. **AI Engineer**\n   Mode: hybrid | Location: Hyderabad, India\n   Apply: https://alumnx.com/jobs/abc\n\n2. **Data Analyst**\n   Mode: office",
  );

  it("removes duplicates and combines fields from both searches", () => {
    const resumeJobs = normalizeJobsSearchResult(byResume, observedAt);
    expect(resumeJobs).toHaveLength(1);
    const merged = mergeJobs([
      resumeJobs,
      normalizeJobsSearchResult(byKeyword, observedAt),
    ]);
    expect(merged).toHaveLength(2);
    expect(merged[0]?.candidate).toMatchObject({
      company: "Example Co",
      workMode: "hybrid",
      requirements: { skills: ["Python", "SQL"], experience: ["0-3 yrs"] },
    });
    expect(merged[1]?.candidate).toMatchObject({
      title: "Data Analyst",
      company: null,
      sourceUrl: null,
    });
  });

  it("treats the live empty response as no jobs and rejects unknown formats", () => {
    expect(
      normalizeJobsSearchResult(
        text('No active jobs found matching "x".'),
        observedAt,
      ),
    ).toEqual([]);
    expect(() =>
      normalizeJobsSearchResult(text("<html>oops</html>"), observedAt),
    ).toThrow("unrecognized");
  });

  it("does not retry permanent failures or expose provider errors", async () => {
    const callTool = vi.fn().mockRejectedValue(new Error("https://private"));
    await expect(
      runJobsSearch(
        { callTool },
        {
          name: "search_jobs_by_keyword",
          arguments: { keyword: "python" },
        },
      ),
    ).rejects.toThrow("Alumnx Jobs search is unavailable.");
    expect(callTool).toHaveBeenCalledTimes(1);
  });

  it("reads descriptions only from official listing pages", async () => {
    const request = vi
      .fn()
      .mockResolvedValue(
        new Response(
          '<script type="application/ld+json">{"@type":"JobPosting","description":"Build agents","hiringOrganization":{"name":"Example Co"}}</script>',
        ),
      );
    vi.stubGlobal("fetch", request);
    expect(await readListingPage("https://evil.example/jobs/abc")).toBeNull();
    expect(await readListingPage("https://alumnx.com/jobs/../x")).toBeNull();
    expect(request).not.toHaveBeenCalled();
    expect(await readListingPage("https://alumnx.com/jobs/abc")).toEqual({
      description: "Build agents",
      company: "Example Co",
    });
  });
});

describe("ranking", () => {
  it("scores evidenced skills and lists the rest as not evidenced", () => {
    const [ranked] = rankJobs(profile, [
      candidate({
        requirements: {
          skills: ["Python", "React", "LLMs", "Vector Databases", "Java"],
        },
      }),
    ]);
    expect(ranked).toMatchObject({
      matchedSkills: ["Python", "React", "LLMs", "Vector Databases"],
      missingSkills: ["Java"],
      objectiveScore: 80,
      preferenceScore: null,
      label: "STRONG_MATCH",
      breakdown: { skills: 80, experience: null, projects: null },
    });
  });

  it("keeps listings without skills unknown and ranks them last", () => {
    const ranked = rankJobs(profile, [
      candidate({
        title: "Unknown",
        requirements: { experience: ["Fresher"] },
      }),
      candidate({ title: "Weak", requirements: { skills: ["Java"] } }),
    ]);
    expect(ranked.map(({ title, label }) => [title, label])).toEqual([
      ["Weak", "STRETCH_ROLE"],
      ["Unknown", "UNKNOWN"],
    ]);
    expect(ranked[1]?.objectiveScore).toBeNull();
  });

  it("compares stated years with the minimum the listing asks for", () => {
    const [ranked] = rankJobs(profile, [
      candidate({
        requirements: { skills: ["Python"], experience: ["4-8 yrs"] },
      }),
    ]);
    expect(ranked?.breakdown.experience).toBe(50);
  });

  it("reranks by preference without changing objective fit", () => {
    const jobs = [
      candidate({
        title: "Remote",
        workMode: "remote",
        requirements: { skills: ["Python"] },
      }),
      candidate({
        title: "Hybrid",
        workMode: "hybrid",
        requirements: { skills: ["Python"] },
      }),
    ];
    const ranked = rankJobs(profile, jobs, { workMode: "hybrid" });
    expect(ranked.map(({ title }) => title)).toEqual(["Hybrid", "Remote"]);
    expect(ranked.map(({ objectiveScore }) => objectiveScore)).toEqual([
      100, 100,
    ]);
    expect(ranked.map(({ preferenceScore }) => preferenceScore)).toEqual([
      100, 0,
    ]);
  });

  it("removes contact details from outbound search text", () => {
    const outbound = searchText({
      ...profile,
      projects: ["Site a@example.org +91 90000 00000 https://me.example"],
    });
    expect(outbound).toContain("Skills: Python");
    expect(outbound).not.toMatch(/@|90000|https/);
  });
});

describe("resume extraction", () => {
  it.each(["pdf", "docx"])("reads text from a %s resume", async (format) => {
    const document = validateResumeUpload({
      filename: "resume." + format,
      mediaType: "",
      bytes: readFileSync("tests/fixtures/synthetic-resume." + format),
    });
    expect(await resumeExtractor.extract(document)).toContain("FastAPI");
  });

  it("rejects a corrupt document", async () => {
    const document = validateResumeUpload({
      filename: "resume.docx",
      mediaType: "",
      bytes: Buffer.from("PK\x03\x04 broken"),
    });
    await expect(resumeExtractor.extract(document)).rejects.toThrow(
      "Could not extract text",
    );
  });
});

describe("career advisor", () => {
  const environment = {
    PORT: 3001,
    HOST: "127.0.0.1",
    QDRANT_COLLECTION: "fixture",
    GEMINI_FLASH_MODEL: "fixture",
  };
  const input = {
    actorId: randomUUID(),
    conversationId: randomUUID(),
    requestId: randomUUID(),
    route: "JOB_CONTEXT" as const,
    message: { text: "How do I prepare?" },
    context: { summary: null, recentMessages: [] },
  };

  it("labels guidance and removes links that no listing supplied", async () => {
    const generate = vi
      .fn()
      .mockResolvedValue({ text: "Practise. See https://made-up.example/x." });
    const advisor = createCareerAdvisor(
      environment,
      { generate },
      async () => ({
        jobs: [],
        profile,
      }),
    );
    const answer = await advisor.answer(input);
    expect(answer?.text).toContain("[link removed]");
    expect(answer?.text).toContain("general guidance");
    expect(answer?.citations).toEqual([]);
  });

  it("skips the model when there is no resume or job to discuss", async () => {
    const generate = vi.fn();
    const advisor = createCareerAdvisor(
      environment,
      { generate },
      async () => ({
        jobs: [],
        profile: null,
      }),
    );
    expect(await advisor.answer(input)).toBeNull();
    expect(generate).not.toHaveBeenCalled();
  });
});

import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { describe, expect, it, vi } from "vitest";
import {
  discoverJobsSearchTools,
  jobsSearchRequest,
} from "../apps/api/src/modules/jobs/mcp.js";
import {
  extractResumeProfile,
  maxResumeBytes,
  validateResumeUpload,
} from "../apps/api/src/modules/resumes/document.js";

const pdf = {
  filename: "fixture.pdf",
  mediaType: "application/pdf",
  bytes: Buffer.from("%PDF-1.7\nsynthetic"),
};

describe("resume extraction boundary", () => {
  it.each([
    ["pdf", "application/pdf", "%PDF-1.7"],
    ["doc", "application/msword", "\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1"],
    [
      "docx",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "PK\x03\x04",
    ],
  ])(
    "routes a matching %s signature to the correct parser format",
    (format, expectedType, header) => {
      const document = validateResumeUpload({
        filename: "fixture." + format.toUpperCase(),
        mediaType: "application/octet-stream",
        bytes: Buffer.from(header, "latin1"),
      });
      expect(document).toMatchObject({ format, mediaType: expectedType });
    },
  );

  it("rejects size, filename, and type mismatches", () => {
    expect(() =>
      validateResumeUpload({ ...pdf, filename: "../fixture.pdf" }),
    ).toThrow("filename");
    expect(() =>
      validateResumeUpload({
        ...pdf,
        bytes: new Uint8Array(maxResumeBytes + 1),
      }),
    ).toThrow("10 MiB");
    expect(() =>
      validateResumeUpload({ ...pdf, mediaType: "application/msword" }),
    ).toThrow("file type");
    expect(() =>
      validateResumeUpload({ ...pdf, bytes: Buffer.from("synthetic") }),
    ).toThrow("file content");
    expect(() =>
      validateResumeUpload({ ...pdf, filename: "fixture.zip" }),
    ).toThrow("PDF or Word");
  });

  it("hands only extracted text to the generator and validates the result", async () => {
    const parsedProfile = {
      skills: ["TypeScript"],
      experience: [],
      education: [],
      qualifications: [],
      projects: [],
    };
    const extractor = {
      extract: vi.fn().mockResolvedValue("  Synthetic sample text  "),
    };
    const generator = vi.fn().mockResolvedValue(parsedProfile);
    await expect(
      extractResumeProfile(pdf, extractor, generator),
    ).resolves.toEqual(parsedProfile);
    expect(generator).toHaveBeenCalledWith("Synthetic sample text");

    generator.mockResolvedValue({
      ...parsedProfile,
      unexpected: "discard this",
    });
    await expect(
      extractResumeProfile(pdf, extractor, generator),
    ).rejects.toThrow("invalid profile");

    generator.mockClear();
    extractor.extract.mockResolvedValue(" ");
    await expect(
      extractResumeProfile(pdf, extractor, generator),
    ).rejects.toThrow("No readable text");
    expect(generator).not.toHaveBeenCalled();
  });
});

describe("Alumnx Jobs discovery boundary", () => {
  function descriptor(name: string): Tool {
    return { name, inputSchema: { type: "object" } };
  }

  it("validates the two confirmed search input shapes", () => {
    const example = {
      name: "search_jobs_by_resume",
      arguments: { resumeText: "Synthetic engineering profile", topN: 10 },
    };
    expect(jobsSearchRequest.parse(example)).toEqual(example);
    expect(
      jobsSearchRequest.safeParse({
        name: "search_jobs_by_keyword",
        arguments: { keyword: "TypeScript" },
      }).success,
    ).toBe(true);
    expect(
      jobsSearchRequest.safeParse({
        name: "search_jobs_by_resume",
        arguments: { keyword: "TypeScript" },
      }).success,
    ).toBe(false);
    expect(
      jobsSearchRequest.safeParse({ name: "post_job", arguments: {} }).success,
    ).toBe(false);
  });

  it("returns only allowed search descriptors across pages", async () => {
    const keyword = descriptor("search_jobs_by_keyword");
    const resume = descriptor("search_jobs_by_resume");
    const listTools = vi
      .fn()
      .mockResolvedValueOnce({
        tools: [keyword, descriptor("post_job")],
        nextCursor: "next",
      })
      .mockResolvedValueOnce({ tools: [resume, descriptor("update_job")] });
    await expect(discoverJobsSearchTools({ listTools })).resolves.toEqual([
      keyword,
      resume,
    ]);
    expect(listTools).toHaveBeenLastCalledWith(
      { cursor: "next" },
      { timeout: 5_000 },
    );
  });

  it("does not leak provider errors and bounds discovery", async () => {
    const listTools = vi
      .fn()
      .mockRejectedValue(new Error("sensitive provider detail"));
    await expect(discoverJobsSearchTools({ listTools })).rejects.toThrow(
      /^Could not discover Alumnx Jobs search tools\.$/,
    );
    listTools.mockClear();
    listTools.mockResolvedValue({ tools: [], nextCursor: "repeated" });
    await expect(discoverJobsSearchTools({ listTools })).rejects.toThrow(
      "page limit",
    );
    expect(listTools).toHaveBeenCalledTimes(5);
  });
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dailyTrend, lastDays } from "../apps/web/src/dashboard/date-range";
import { sortUsage } from "../apps/web/src/dashboard/sort-usage";
import { createChatApi } from "../apps/web/src/lib/chat-api";
import {
  createDashboardApi,
  type UsageRow,
} from "../apps/web/src/lib/dashboard-api";
import {
  formatCost,
  formatDuration,
  humanize,
  usageSummary,
} from "../apps/web/src/lib/format";
import { prepareResumeFile } from "../apps/web/src/lib/resume-file";
import { Markdown } from "../apps/web/src/markdown";
import { MessageList } from "../apps/web/src/message-list";
import { readPreferences } from "../apps/web/src/resume-panel";

const uuid = (suffix: number) =>
  "00000000-0000-4000-8000-" + String(suffix).padStart(12, "0");
const createdAt = "2026-12-30T12:30:00Z";
const chat = createChatApi("fixture-token");

function mockResponse(body: unknown, status = 200) {
  const fetch = vi.fn().mockResolvedValue(Response.json(body, { status }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

afterEach(() => vi.unstubAllGlobals());

describe("career API", () => {
  it("uploads the file as multipart and leaves the content type to the browser", async () => {
    const resume = {
      id: uuid(1),
      filename: "resume.pdf",
      status: "PROCESSING",
      profile: null,
      createdAt,
    };
    const fetch = mockResponse(resume, 201);
    const file = new File(["synthetic"], "resume.pdf");
    await expect(chat.uploadResume(uuid(2), file)).resolves.toEqual(resume);

    const [path, init] = fetch.mock.calls[0]!;
    expect(path).toBe("/api/conversations/" + uuid(2) + "/resumes");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ Authorization: "Bearer fixture-token" });
    expect(init.body.get("file").name).toBe("resume.pdf");
  });

  it("sends attached job IDs with a message", async () => {
    const fetch = mockResponse([], 201);
    await chat.send(uuid(2), "Compare these", [uuid(3), uuid(4)]);
    expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual({
      text: "Compare these",
      jobIds: [uuid(3), uuid(4)],
    });
  });

  it("saves feedback with PUT and reports the API error on failure", async () => {
    const fetch = mockResponse({ rating: "NOT_HAPPY" });
    await expect(chat.rate(uuid(5), "NOT_HAPPY")).resolves.toEqual({
      rating: "NOT_HAPPY",
    });
    expect(fetch).toHaveBeenCalledWith(
      "/api/messages/" + uuid(5) + "/feedback",
      expect.objectContaining({
        method: "PUT",
        body: '{"rating":"NOT_HAPPY"}',
      }),
    );

    mockResponse(
      {
        error: {
          code: "NOT_FOUND",
          message: "Message not found.",
          requestId: uuid(6),
        },
      },
      404,
    );
    await expect(chat.rate(uuid(5), "HAPPY")).rejects.toThrow(
      "Message not found.",
    );
  });

  it("falls back to a plain message when an error body is not JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("Bad gateway", { status: 502 })),
    );
    await expect(chat.resumes()).rejects.toThrow("could not complete");
  });
});

describe("dashboard API", () => {
  const api = createDashboardApi("fixture-token");

  it("queries usage by group and patches account status", async () => {
    let fetch = mockResponse([]);
    await api.usage({ from: "2026-12-01", to: "2026-12-30" }, "CONVERSATION");
    expect(fetch.mock.calls[0]![0]).toBe(
      "/api/analytics/usage?from=2026-12-01&to=2026-12-30&by=CONVERSATION",
    );

    const account = {
      id: uuid(7),
      displayName: null,
      role: "USER",
      status: "SUSPENDED",
      email: "person@example.test",
      createdAt,
    };
    fetch = mockResponse(account);
    await api.changeStatus(uuid(7), "SUSPENDED", " Spam ");
    expect(fetch).toHaveBeenCalledWith(
      "/api/admin/accounts/" + uuid(7) + "/status",
      expect.objectContaining({
        method: "PATCH",
        body: '{"status":"SUSPENDED","reason":"Spam"}',
      }),
    );
  });

  it("rejects an unexpected recommendation receipt", async () => {
    mockResponse({ recorded: true }, 201);
    await expect(api.recommend(uuid(7), "SUSPEND", "Spam")).resolves.toEqual({
      recorded: true,
    });
    mockResponse({}, 201);
    await expect(api.recommend(uuid(7), "SUSPEND", "Spam")).rejects.toThrow(
      "unexpected response",
    );
  });
});

describe("resume input", () => {
  it("checks type and size and fills in a missing media type", () => {
    expect(prepareResumeFile(new File(["x"], "CV.DOC")).type).toBe(
      "application/msword",
    );
    expect(() => prepareResumeFile(new File(["x"], "cv.png"))).toThrow(
      "Choose a PDF",
    );
    expect(() => prepareResumeFile(new File([], "cv.pdf"))).toThrow("empty");
    const large = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "cv.pdf");
    expect(() => prepareResumeFile(large)).toThrow("larger than 10 MB");
  });

  it("omits blank preferences and splits technologies", () => {
    const form = new FormData();
    form.set("role", "  ");
    expect(readPreferences(form)).toBeUndefined();
    form.set("technologies", "Python, , SQL ");
    expect(readPreferences(form)).toEqual({ technologies: ["Python", "SQL"] });
  });
});

describe("rendering", () => {
  const render = (text: string) =>
    renderToStaticMarkup(createElement(Markdown, { text }));

  it("renders paragraphs, bold text and lists", () => {
    expect(render("Two **core** programs:\n- One\n- **Two**\n\nDone.")).toBe(
      "<p>Two <strong>core</strong> programs:</p>" +
        "<ul><li>One</li><li><strong>Two</strong></li></ul><p>Done.</p>",
    );
    expect(render("2. Second\n3. Third")).toBe(
      '<ol start="2"><li>Second</li><li>Third</li></ol>',
    );
  });

  it("escapes markup and leaves unmatched asterisks alone", () => {
    expect(render("<img src=x onerror=alert(1)> 2 ** 3")).toBe(
      "<p>&lt;img src=x onerror=alert(1)&gt; 2 ** 3</p>",
    );
  });

  it("shows no selected rating until the user rates an answer", () => {
    const message = {
      id: uuid(8),
      conversationId: uuid(2),
      author: "ASSISTANT" as const,
      text: "Hello",
      citations: [],
      createdAt,
    };
    const list = (feedback: "NEUTRAL" | null) =>
      renderToStaticMarkup(
        createElement(MessageList, {
          messages: [{ ...message, feedback }],
          pendingText: "",
          onShowSources: () => {},
          onRate: async () => {},
        }),
      );
    expect(list(null)).not.toContain('aria-pressed="true"');
    expect(list("NEUTRAL")).toContain('aria-pressed="true">Neutral');
  });
});

describe("usage and dates", () => {
  it("keeps unknown usage distinct from zero", () => {
    expect(formatCost(null)).toBe("Unknown");
    expect(formatCost(0)).toBe("$0.00");
    expect(formatCost(0.00123)).toBe("$0.0012");
    expect(formatCost(0.00001)).toBe("<$0.0001");
    expect(formatDuration(null)).toBe("Unknown");
    expect(formatDuration(1540)).toBe("1.5 s");
    expect(
      usageSummary({
        totalTokens: null,
        estimatedCostUsd: null,
        missingUsageCalls: 1,
      }),
    ).toBe("Tokens unknown · estimated cost unknown (partial)");
    expect(
      usageSummary({
        totalTokens: 1234,
        estimatedCostUsd: 0.02,
        missingUsageCalls: 0,
      }),
    ).toBe("1,234 tokens · $0.02 estimated cost");
  });

  it("builds inclusive UTC ranges and leaves unrecorded days blank", () => {
    const now = Date.parse("2026-12-30T23:59:00Z");
    expect(lastDays(30, now)).toEqual({ from: "2026-12-01", to: "2026-12-30" });
    const usage = {
      inputTokens: 1,
      outputTokens: 1,
      totalTokens: 2,
      estimatedCostUsd: null,
      calls: 1,
      missingUsageCalls: 0,
    };
    expect(
      dailyTrend([{ date: "2026-12-30", usage }], {
        from: "2026-12-29",
        to: "2026-12-30",
      }),
    ).toEqual([
      { date: "2026-12-29", totalTokens: null, estimatedCostUsd: null },
      { date: "2026-12-30", totalTokens: 2, estimatedCostUsd: null },
    ]);
  });

  it("sorts unknown values last in both directions", () => {
    const row = (owner: string, estimatedCostUsd: number | null): UsageRow => ({
      id: uuid(9),
      owner,
      queries: 1,
      usage: {
        inputTokens: 1,
        outputTokens: 1,
        totalTokens: 2,
        estimatedCostUsd,
        calls: 1,
        missingUsageCalls: 0,
      },
    });
    const rows = [row("unknown", null), row("low", 1), row("high", 2)];
    const owners = (descending: boolean) =>
      sortUsage(rows, { key: "estimatedCostUsd", descending }).map(
        (entry) => entry.owner,
      );
    expect(owners(true)).toEqual(["high", "low", "unknown"]);
    expect(owners(false)).toEqual(["low", "high", "unknown"]);
  });

  it("turns identifiers into words", () => {
    expect(humanize("ACCOUNT_SUSPENDED")).toBe("Account suspended");
    expect(humanize("hardConstraints")).toBe("Hard constraints");
  });
});

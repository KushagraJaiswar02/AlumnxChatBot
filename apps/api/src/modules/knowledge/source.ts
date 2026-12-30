import { createHash } from "node:crypto";
import { z } from "zod";

const documentId = "12lz4L7rbOod86ouZ_ir5pd_uwySbnuw6uUKwNaZcd84";
export const officialSourceUrl =
  "https://docs.google.com/document/d/" + documentId + "/edit";
const officialExportUrl =
  "https://docs.google.com/document/d/" + documentId + "/export?format=md";
const maxSourceLength = 500_000;
const chunkTarget = 2000;
const maxBlockLength = 4200;

export const knowledgeChunkSchema = z.object({
  chunkId: z.uuid(),
  sourceId: z.string().min(1),
  sourceUrl: z.literal(officialSourceUrl),
  documentVersion: z.string().regex(/^[a-f0-9]{64}$/),
  headingPath: z.array(z.string().min(1).max(160)).max(6),
  text: z.string().min(1).max(maxSourceLength),
});
export type KnowledgeChunk = z.infer<typeof knowledgeChunkSchema>;

export function knowledgeFingerprint(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function chunkUuid(input: string) {
  const hex = knowledgeFingerprint(input).slice(0, 32);
  const variant = ((parseInt(hex[16] ?? "0", 16) & 3) | 8).toString(16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    "8" + hex.slice(13, 16),
    variant + hex.slice(17, 20),
    hex.slice(20),
  ].join("-");
}

export async function fetchOfficialKnowledgeMarkdown() {
  const response = await fetch(officialExportUrl, {
    signal: AbortSignal.timeout(15_000),
    headers: { Accept: "text/markdown, text/plain" },
  });
  if (
    !response.ok ||
    !/text\/(?:x-)?(?:markdown|plain)/i.test(
      response.headers.get("content-type") ?? "",
    )
  ) {
    throw new Error("Could not load the official knowledge Markdown export.");
  }

  const markdown = await response.text();
  if (!markdown.trim() || markdown.length > maxSourceLength) {
    throw new Error(
      "The official knowledge Markdown export has an invalid size.",
    );
  }
  return markdown;
}

function markdownSections(markdown: string) {
  const headings: { level: number; title: string }[] = [];
  const sections: { headingPath: string[]; text: string }[] = [];
  let lines: string[] = [];
  let fence: string | undefined;

  function saveSection() {
    const text = lines.join("\n").trim();
    if (text)
      sections.push({ headingPath: headings.map(({ title }) => title), text });
    lines = [];
  }

  for (const line of markdown.split("\n")) {
    const fenceMarker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fenceMarker) {
      if (!fence) fence = fenceMarker;
      else if (
        fenceMarker[0] === fence[0] &&
        fenceMarker.length >= fence.length &&
        /^\s*$/.test(line.trimStart().slice(fenceMarker.length))
      ) {
        fence = undefined;
      }
      lines.push(line);
      continue;
    }
    const heading = fence ? null : /^ {0,3}(#{1,6})[ \t]+(.+?)\s*$/.exec(line);
    if (!heading) {
      lines.push(line);
      continue;
    }

    saveSection();
    const level = heading[1]!.length;
    const title = heading[2]!
      .replace(/[ \t]+#+$/, "")
      .replace(/[*_`]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    while (headings.at(-1) && headings.at(-1)!.level >= level) headings.pop();
    if (title) headings.push({ level, title: title.slice(0, 160) });
  }

  saveSection();
  return sections;
}

function splitLongParagraph(text: string) {
  const parts: string[] = [];
  let remaining = text;
  while (remaining.length > maxBlockLength) {
    const candidate = remaining.slice(0, maxBlockLength);
    const lastSpace = candidate.search(/\s\S*$/);
    const cut = lastSpace > chunkTarget ? lastSpace : maxBlockLength;
    parts.push(remaining.slice(0, cut).trim());
    remaining = remaining.slice(cut).trimStart();
  }
  if (remaining) parts.push(remaining);
  return parts;
}

function boundedBlocks(block: string) {
  if (block.length <= maxBlockLength) return [block];
  const [columns, delimiters, ...rows] = block.split("\n");
  if (
    !columns ||
    !delimiters ||
    !/^\s*\|?[\s:|-]*-{2,}[\s:|-]*\|?\s*$/.test(delimiters) ||
    !rows.length
  ) {
    return splitLongParagraph(block);
  }

  const header = columns + "\n" + delimiters;
  const groups: string[] = [];
  let table = header;
  for (const row of rows) {
    if (table !== header && table.length + row.length + 1 > chunkTarget) {
      groups.push(table);
      table = header;
    }
    table += "\n" + row;
  }
  groups.push(table);
  return groups;
}

// Google's Markdown export embeds images as data URIs and escapes ordinary punctuation.
function cleanExport(markdown: string) {
  return markdown
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .replace(/^\[[^\]]+\]:\s*<?data:.*$/gm, "")
    .replace(/!\[[^\]]*\](?:\[[^\]]*\]|\([^)]*\))/g, "")
    .replace(/\\([!-/:-@[-`{-~])/g, "$1")
    .trim();
}

export function prepareKnowledge(markdown: string) {
  const normalized = cleanExport(markdown);
  if (!normalized || normalized.length > maxSourceLength) {
    throw new Error("The knowledge document has an invalid size.");
  }
  const version = knowledgeFingerprint(normalized);
  const chunks: KnowledgeChunk[] = [];

  for (const section of markdownSections(normalized)) {
    let pending: string[] = [];
    function flush() {
      if (!pending.length) return;
      const text = pending.join("\n\n");
      const chunkId = chunkUuid(
        JSON.stringify([
          documentId,
          version,
          chunks.length,
          section.headingPath,
          text,
        ]),
      );
      chunks.push(
        knowledgeChunkSchema.parse({
          chunkId,
          sourceId: documentId,
          sourceUrl: officialSourceUrl,
          documentVersion: version,
          headingPath: section.headingPath,
          text,
        }),
      );
      pending = [];
    }

    for (const paragraph of section.text.split(/\n[ \t]*\n+/)) {
      for (const block of boundedBlocks(paragraph.trim())) {
        if (!block) continue;
        if (
          pending.length &&
          pending.join("\n\n").length + block.length + 2 > chunkTarget
        )
          flush();
        pending.push(block);
      }
    }
    flush();
  }

  if (!chunks.length)
    throw new Error("The knowledge document contains no indexable sections.");
  return { version, chunks };
}

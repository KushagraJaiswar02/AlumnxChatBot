import { parentPort, workerData } from "node:worker_threads";
import WordExtractor from "word-extractor";
import { extractText, getDocumentProxy } from "unpdf";
import { fromBuffer } from "yauzl";
import type { ResumeDocument } from "./document.js";

const maxPdfPages = 40;
const maxResumeCharacters = 100_000;
const maxArchiveEntries = 512;
const maxArchiveBytes = 32 * 1024 * 1024;
const maxEntryBytes = 12 * 1024 * 1024;

function checkWordArchive(bytes: Buffer) {
  return new Promise<void>((resolve, reject) => {
    fromBuffer(
      bytes,
      { lazyEntries: true, strictFileNames: true, validateEntrySizes: true },
      (error, archive) => {
        if (error || !archive)
          return reject(new Error("Invalid Word archive."));
        let totalBytes = 0;
        let documentFound = false;
        let contentTypesFound = false;
        if (archive.entryCount > maxArchiveEntries) {
          archive.close();
          return reject(new Error("Word archive contains too many entries."));
        }
        archive.once("error", () => reject(new Error("Invalid Word archive.")));
        archive.once("end", () => {
          archive.close();
          if (!documentFound || !contentTypesFound)
            reject(new Error("Invalid Word archive."));
          else resolve();
        });
        archive.on("entry", (entry) => {
          totalBytes += entry.uncompressedSize;
          if (
            entry.uncompressedSize > maxEntryBytes ||
            totalBytes > maxArchiveBytes
          ) {
            archive.close();
            return reject(new Error("Word archive is too large."));
          }
          if (entry.fileName === "word/document.xml") documentFound = true;
          if (entry.fileName === "[Content_Types].xml")
            contentTypesFound = true;
          archive.readEntry();
        });
        archive.readEntry();
      },
    );
  });
}

async function extractDocument({
  format,
  bytes,
}: Pick<ResumeDocument, "format" | "bytes">) {
  if (format === "pdf") {
    const pdf = await getDocumentProxy(new Uint8Array(bytes), {
      disableAutoFetch: true,
      disableFontFace: true,
      stopAtErrors: true,
      verbosity: 0,
    });
    try {
      if (pdf.numPages > maxPdfPages)
        throw new Error("PDF page limit exceeded.");
      const result = await extractText(pdf, { mergePages: true });
      return result.text;
    } finally {
      await pdf.loadingTask.destroy();
    }
  }

  const buffer = Buffer.from(bytes);
  if (format === "docx") await checkWordArchive(buffer);
  return (await new WordExtractor().extract(buffer)).getBody();
}

try {
  const text = await extractDocument(workerData);
  if (text.length > maxResumeCharacters)
    throw new Error("Resume text limit exceeded.");
  parentPort?.postMessage(text);
} catch {
  parentPort?.postMessage(null);
}

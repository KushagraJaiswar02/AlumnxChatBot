import { resumeMediaType, resumeProfile } from "@alumnx/shared";
import type { z } from "zod";

export const maxResumeBytes = 10 * 1024 * 1024;

const formats = {
  pdf: { mediaType: "application/pdf", signature: "%PDF-" },
  doc: {
    mediaType: "application/msword",
    signature: "\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1",
  },
  docx: {
    mediaType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    signature: "PK\x03\x04",
  },
} as const;

type ResumeFormat = keyof typeof formats;
type ResumeProfile = z.infer<typeof resumeProfile>;

interface ResumeUpload {
  filename: string;
  mediaType: string;
  bytes: Uint8Array;
}

export interface ResumeDocument extends ResumeUpload {
  format: ResumeFormat;
  mediaType: z.infer<typeof resumeMediaType>;
}

export interface ResumeExtractor {
  // Verify the document structure and enforce parser resource limits before returning text.
  extract(document: ResumeDocument): Promise<string>;
}

export type ResumeProfileGenerator = (resumeText: string) => Promise<unknown>;

export function validateResumeUpload(upload: ResumeUpload): ResumeDocument {
  const { bytes } = upload;
  const filename = upload.filename.trim();
  if (!filename || filename.length > 255 || /[/\\\p{Cc}]/u.test(filename)) {
    throw new Error("Invalid resume filename.");
  }
  if (!bytes.byteLength || bytes.byteLength > maxResumeBytes) {
    throw new Error("Resume must contain data and be no larger than 10 MiB.");
  }

  const extension = /\.(pdf|docx?)$/i.exec(filename)?.[1]?.toLowerCase();
  if (extension !== "pdf" && extension !== "doc" && extension !== "docx") {
    throw new Error("Resume must be a PDF or Word document.");
  }

  const { mediaType, signature } = formats[extension];
  const declaredType = upload.mediaType.trim().toLowerCase();
  if (
    declaredType &&
    declaredType !== "application/octet-stream" &&
    declaredType !== mediaType
  ) {
    throw new Error("Resume file type does not match its filename.");
  }
  const header = Buffer.from(bytes.subarray(0, signature.length)).toString(
    "latin1",
  );
  if (header !== signature) {
    throw new Error("Resume file content does not match its filename.");
  }
  return { filename, mediaType, format: extension, bytes };
}

export async function extractResumeProfile(
  upload: ResumeUpload,
  extractor: ResumeExtractor,
  generateProfile: ResumeProfileGenerator,
): Promise<ResumeProfile> {
  const document = validateResumeUpload(upload);
  const text = (await extractor.extract(document)).trim();
  if (!text) throw new Error("No readable text was found in the resume.");
  const result: unknown = await generateProfile(text);
  const parsed = resumeProfile.safeParse(result);
  if (!parsed.success)
    throw new Error("Resume analysis returned an invalid profile.");
  return parsed.data;
}

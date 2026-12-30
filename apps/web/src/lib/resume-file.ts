const maxBytes = 10 * 1024 * 1024;
const mediaTypes = new Map([
  ["pdf", "application/pdf"],
  ["doc", "application/msword"],
  [
    "docx",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ],
]);

// Browsers can leave `type` empty for Word files when Word is not installed, so
// the media type comes from the extension. The API checks the file contents.
export function prepareResumeFile(file: File) {
  const extension = file.name.split(".").at(-1)?.toLowerCase() ?? "";
  const type = mediaTypes.get(extension);
  if (!type) throw new Error("Choose a PDF, DOC, or DOCX file.");
  if (file.size === 0) throw new Error("This file is empty.");
  if (file.size > maxBytes)
    throw new Error("This file is larger than 10 MB. Choose a smaller file.");
  return file.type === type ? file : new File([file], file.name, { type });
}

export const resumeBucket = "resumes";

export interface ResumeStorage {
  save(path: string, content: Uint8Array, mediaType: string): Promise<void>;
  remove(path: string): Promise<void>;
}

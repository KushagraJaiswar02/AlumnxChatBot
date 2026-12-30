import { Worker } from "node:worker_threads";
import type { ResumeExtractor } from "./document.js";

const extractionTimeoutMs = 10_000;

export const resumeExtractor: ResumeExtractor = {
  extract({ format, bytes }) {
    const entry = import.meta.url.endsWith(".ts")
      ? "./extract-worker.ts"
      : "./extract-worker.js";
    const worker = new Worker(new URL(entry, import.meta.url), {
      workerData: { format, bytes },
      resourceLimits: {
        maxOldGenerationSizeMb: 128,
        maxYoungGenerationSizeMb: 32,
      },
    });
    return new Promise((resolve, reject) => {
      function finish(text?: string) {
        clearTimeout(timeout);
        worker.removeAllListeners();
        worker.on("error", () => undefined);
        void worker.terminate().catch(() => undefined);
        if (text === undefined)
          reject(new Error("Could not extract text from this resume."));
        else resolve(text);
      }
      const timeout = setTimeout(finish, extractionTimeoutMs);
      worker.once("message", (value: unknown) =>
        finish(typeof value === "string" ? value : undefined),
      );
      worker.once("error", () => finish());
      worker.once("exit", () => finish());
    });
  },
};

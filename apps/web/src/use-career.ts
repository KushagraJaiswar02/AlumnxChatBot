import { useCallback, useEffect, useRef, useState } from "react";
import {
  readableError,
  type ChatApi,
  type Job,
  type JobPreferences,
} from "./lib/chat-api";
import { prepareResumeFile } from "./lib/resume-file";
import { useLoad } from "./lib/use-load";

export const maxAttachedJobs = 10;

export type Career = ReturnType<typeof useCareer>;

export function useCareer({
  api,
  conversationId,
  ensureConversation,
  onJobsFound,
}: {
  api: ChatApi;
  conversationId: string | undefined;
  ensureConversation: () => Promise<string>;
  onJobsFound: () => void;
}) {
  const resumes = useLoad(
    useCallback((signal: AbortSignal) => api.resumes(signal), [api]),
  );
  const loadedSearches = useLoad(
    useCallback(
      async (signal: AbortSignal) => ({
        conversationId,
        searches: conversationId
          ? await api.jobSearches(conversationId, signal)
          : [],
      }),
      [api, conversationId],
    ),
  );
  const [uploading, setUploading] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [searchingResumeId, setSearchingResumeId] = useState("");
  const [searchError, setSearchError] = useState<{
    resumeId: string;
    message: string;
  }>();
  const [attached, setAttached] = useState<Job[]>([]);
  const currentConversation = useRef(conversationId);

  useEffect(() => {
    currentConversation.current = conversationId;
    setSearchError(undefined);
  }, [conversationId]);

  async function upload(file: File) {
    setUploadError("");
    try {
      const prepared = prepareResumeFile(file);
      setUploading(file.name);
      await api.uploadResume(await ensureConversation(), prepared);
    } catch (error) {
      setUploadError(readableError(error));
    } finally {
      setUploading("");
      resumes.reload();
    }
  }

  async function remove(resumeId: string) {
    await api.deleteResume(resumeId);
    setAttached([]);
    resumes.reload();
    loadedSearches.reload();
  }

  async function search(resumeId: string, preferences?: JobPreferences) {
    setSearchError(undefined);
    setSearchingResumeId(resumeId);
    let target: string | undefined;
    try {
      target = await ensureConversation();
      await api.findJobs(target, resumeId, preferences);
      if (currentConversation.current === target) {
        loadedSearches.reload();
        onJobsFound();
      }
    } catch (error) {
      if (!target || currentConversation.current === target)
        setSearchError({ resumeId, message: readableError(error) });
    } finally {
      setSearchingResumeId("");
    }
  }

  function toggleAttached(job: Job) {
    setAttached((previous) => {
      if (previous.some((entry) => entry.id === job.id))
        return previous.filter((entry) => entry.id !== job.id);
      return previous.length < maxAttachedJobs ? [...previous, job] : previous;
    });
  }

  const loaded = loadedSearches.data;
  return {
    resumes,
    searches: {
      ...loadedSearches,
      data:
        loaded?.conversationId === conversationId
          ? loaded?.searches
          : undefined,
    },
    uploading,
    uploadError,
    upload,
    remove,
    searchingResumeId,
    searchError,
    search,
    attached,
    toggleAttached,
    clearAttached: () => setAttached([]),
  };
}

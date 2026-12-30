import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import { Composer } from "./composer";
import { ConfirmDialog, type Confirmation } from "./confirm-dialog";
import { ContextDrawer, SourcesPanel, type DrawerTab } from "./context-drawer";
import { HistoryPanel } from "./history-panel";
import { Icon } from "./icons";
import { JobsPanel } from "./jobs-panel";
import {
  readableError,
  type ChatApi,
  type ChatMessage,
  type Conversation,
  type FeedbackRating,
} from "./lib/chat-api";
import { useLoad } from "./lib/use-load";
import { MessageList } from "./message-list";
import { ResumePanel } from "./resume-panel";
import { UsageDetails } from "./usage-readout";
import { useCareer } from "./use-career";

const prompts = ["What is Alumnx AI Labs?", "What programs are available?"];

export function ChatWorkspace({
  api,
  session,
  client,
  showDashboard,
  canDeleteAccount,
}: {
  api: ChatApi;
  session: Session;
  client: SupabaseClient;
  showDashboard: boolean;
  canDeleteAccount: boolean;
}) {
  const [history, setHistory] = useState<Conversation[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const [historyAttempt, setHistoryAttempt] = useState(0);
  const [active, setActive] = useState<Conversation>();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [threadError, setThreadError] = useState("");
  const [threadAttempt, setThreadAttempt] = useState(0);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [pendingText, setPendingText] = useState("");
  const [actionError, setActionError] = useState("");
  const [desktopHistory, setDesktopHistory] = useState(true);
  const [mobileHistory, setMobileHistory] = useState(false);
  const [drawer, setDrawer] = useState<DrawerTab | null>(null);
  const [sourceMessageId, setSourceMessageId] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const input = useRef<HTMLTextAreaElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const activeId = active?.id;
  const drawerOpen = drawer !== null;

  const career = useCareer({
    api,
    conversationId: activeId,
    ensureConversation: conversationForCareer,
    onJobsFound: () => setDrawer("jobs"),
  });

  useEffect(() => {
    if (!mobileHistory && !drawerOpen) return;
    function closeOnEscape(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape") return;
      setMobileHistory(false);
      setDrawer(null);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mobileHistory, drawerOpen]);

  useEffect(() => {
    const request = new AbortController();
    void api
      .conversations(request.signal)
      .then((data) => {
        if (!request.signal.aborted) {
          setHistory((previous) =>
            [
              ...new Map(
                [...previous, ...data].map((entry) => [entry.id, entry]),
              ).values(),
            ].sort(
              (left, right) =>
                Date.parse(right.updatedAt) - Date.parse(left.updatedAt),
            ),
          );
          setHistoryError("");
          setHistoryLoading(false);
        }
      })
      .catch((error: unknown) => {
        if (!request.signal.aborted) {
          setHistoryError(readableError(error));
          setHistoryLoading(false);
        }
      });
    return () => request.abort();
  }, [api, historyAttempt]);

  useEffect(() => {
    if (!activeId) return;
    const request = new AbortController();
    void api
      .messages(activeId, request.signal)
      .then((data) => {
        if (!request.signal.aborted) {
          setMessages((previous) => [
            ...new Map(
              [...data, ...previous].map((entry) => [entry.id, entry]),
            ).values(),
          ]);
          setThreadError("");
          setThreadLoading(false);
        }
      })
      .catch((error: unknown) => {
        if (!request.signal.aborted) {
          setThreadError(readableError(error));
          setThreadLoading(false);
        }
      });
    return () => request.abort();
  }, [api, activeId, threadAttempt]);

  const lastMessageId = messages.at(-1)?.id;
  useEffect(() => {
    if (viewport.current)
      viewport.current.scrollTop = viewport.current.scrollHeight;
  }, [lastMessageId, pendingText]);

  const searches = career.searches.data ?? [];
  // New messages, searches and resumes may have recorded more billable work.
  const activity = [
    lastMessageId,
    searches[0]?.id,
    career.resumes.data?.[0]?.id,
  ].join();
  const loadedUsage = useLoad(
    useCallback(
      async (signal: AbortSignal) => {
        void activity;
        return {
          conversationId: activeId,
          usage: activeId ? await api.usage(activeId, signal) : undefined,
        };
      },
      [api, activeId, activity],
    ),
  );
  const usage =
    loadedUsage.data?.conversationId === activeId
      ? loadedUsage.data?.usage
      : undefined;

  function selectThread(thread: Conversation) {
    setMobileHistory(false);
    if (thread.id === activeId) return;
    setActive(thread);
    setMessages([]);
    setThreadLoading(true);
    setThreadError("");
    setActionError("");
    setDraft("");
    setSourceMessageId(null);
    career.clearAttached();
  }

  async function newThread() {
    setPending(true);
    setActionError("");
    try {
      const thread = await api.newConversation();
      setHistory((previous) => [thread, ...previous]);
      selectThread(thread);
    } catch (error) {
      setActionError(readableError(error));
    } finally {
      setPending(false);
    }
  }

  function confirmDeleteThread(thread: Conversation) {
    setConfirmation({
      title: "Delete this conversation?",
      description:
        "Its messages, ratings and job results will be permanently deleted. Your resumes stay in the library.",
      action: "Delete conversation",
      async run() {
        await api.deleteConversation(thread.id);
        setHistory((previous) =>
          previous.filter((entry) => entry.id !== thread.id),
        );
        setActive(undefined);
        setMessages([]);
        setThreadError("");
        setSourceMessageId(null);
        career.clearAttached();
      },
    });
  }

  function confirmDeleteAccount() {
    setConfirmation({
      title: "Delete your account?",
      description:
        "Your profile, conversations and resumes will be permanently deleted. This can't be undone.",
      action: "Delete account",
      async run() {
        await api.deleteAccount();
        await client.auth.signOut({ scope: "local" });
      },
    });
  }

  async function ensureConversation(title: string) {
    if (active) return active;
    const thread = await api.newConversation(title);
    setActive(thread);
    setHistory((previous) => [thread, ...previous]);
    return thread;
  }

  async function conversationForCareer() {
    if (active) return active.id;
    setPending(true);
    try {
      return (await ensureConversation("Resume and job search")).id;
    } finally {
      setPending(false);
    }
  }

  async function submit() {
    const text = draft.trim();
    if (pending || threadLoading || threadError || !text) return;
    setPending(true);
    setPendingText(text);
    setDraft("");
    setActionError("");
    try {
      const thread = await ensureConversation(text.slice(0, 80));
      const turn = await api.send(
        thread.id,
        text,
        career.attached.map((job) => job.id),
      );
      setMessages((previous) => [
        ...new Map(
          [...previous, ...turn].map((entry) => [entry.id, entry]),
        ).values(),
      ]);
      const updated = {
        ...thread,
        updatedAt: turn.at(-1)?.createdAt ?? thread.updatedAt,
      };
      setActive(updated);
      setHistory((previous) => [
        updated,
        ...previous.filter((entry) => entry.id !== updated.id),
      ]);
    } catch (error) {
      setActionError(readableError(error));
      setDraft(text);
    } finally {
      setPending(false);
      setPendingText("");
    }
  }

  async function rate(messageId: string, rating: FeedbackRating) {
    const saved = await api.rate(messageId, rating);
    setMessages((previous) =>
      previous.map((entry) =>
        entry.id === messageId ? { ...entry, feedback: saved.rating } : entry,
      ),
    );
  }

  async function signOut() {
    try {
      const { error } = await client.auth.signOut();
      if (error) setActionError(error.message);
    } catch {
      setActionError("Could not sign out. Try again.");
    }
  }

  function showSources(messageId: string | null) {
    setSourceMessageId(messageId);
    setDrawer("sources");
  }

  const sources = messages
    .filter((entry) => !sourceMessageId || entry.id === sourceMessageId)
    .flatMap((entry) => entry.citations);

  return (
    <main
      className="workspace"
      data-desktop-history={desktopHistory}
      data-mobile-history={mobileHistory}
      data-drawer={drawerOpen}
    >
      {mobileHistory && (
        <button
          className="scrim history-scrim"
          aria-label="Close history"
          onClick={() => setMobileHistory(false)}
        />
      )}
      <HistoryPanel
        history={history}
        loading={historyLoading}
        error={historyError}
        activeId={activeId}
        busy={pending}
        email={session.user.email}
        showDashboard={showDashboard}
        onRetry={() => {
          setHistoryLoading(true);
          setHistoryError("");
          setHistoryAttempt((value) => value + 1);
        }}
        onClose={() => setMobileHistory(false)}
        onNew={() => void newThread()}
        onSelect={selectThread}
        onOpenResumes={() => {
          setDrawer("resumes");
          setMobileHistory(false);
        }}
        onDeleteAccount={canDeleteAccount ? confirmDeleteAccount : undefined}
        onSignOut={() => void signOut()}
      />

      <section className="chat-pane" aria-label="Chat">
        <header className="chat-header">
          <div className="chat-heading">
            <button
              className="icon-button desktop-toggle"
              aria-label={desktopHistory ? "Hide history" : "Show history"}
              aria-controls="conversation-history"
              aria-expanded={desktopHistory}
              onClick={() => setDesktopHistory(!desktopHistory)}
            >
              <Icon name="history" />
            </button>
            <button
              className="icon-button mobile-toggle"
              aria-label="Show history"
              aria-controls="conversation-history"
              aria-expanded={mobileHistory}
              onClick={() => setMobileHistory(true)}
            >
              <Icon name="history" />
            </button>
            <h1>{active?.title ?? "Workspace"}</h1>
          </div>
          {active && (
            <button
              className="icon-button header-action"
              aria-label="Delete conversation"
              title="Delete conversation"
              disabled={pending}
              onClick={() => confirmDeleteThread(active)}
            >
              <Icon name="trash" />
            </button>
          )}
          <button
            className="icon-button"
            aria-label={drawerOpen ? "Hide context" : "Show context"}
            aria-controls="chat-context"
            aria-expanded={drawerOpen}
            title="Context"
            onClick={() => (drawerOpen ? setDrawer(null) : showSources(null))}
          >
            <Icon name="context" />
          </button>
        </header>
        <div className="chat-scroll" ref={viewport} aria-busy={threadLoading}>
          {threadLoading && (
            <p className="chat-state muted" role="status">
              Loading conversation…
            </p>
          )}
          {threadError && (
            <div className="chat-state notice" role="alert">
              <p>{threadError}</p>
              <button
                className="text-button"
                onClick={() => {
                  setThreadLoading(true);
                  setThreadError("");
                  setThreadAttempt((value) => value + 1);
                }}
              >
                Retry
              </button>
            </div>
          )}
          {!threadLoading &&
            !threadError &&
            messages.length === 0 &&
            !pendingText && (
              <Welcome
                disabled={pending}
                onPrompt={(prompt) => {
                  setDraft(prompt);
                  input.current?.focus();
                }}
              />
            )}
          {(messages.length > 0 || pendingText) && (
            <MessageList
              messages={messages}
              usage={usage}
              pendingText={pendingText}
              onShowSources={showSources}
              onRate={rate}
            />
          )}
        </div>
        <div className="composer-wrap">
          {actionError && (
            <p className="notice composer-notice" role="alert">
              {actionError}
            </p>
          )}
          {pending && !pendingText && (
            <p className="composer-status" role="status">
              Starting a conversation…
            </p>
          )}
          <Composer
            input={input}
            draft={draft}
            attached={career.attached}
            pending={pending}
            blocked={threadLoading || !!threadError}
            onDraft={setDraft}
            onDetach={career.toggleAttached}
            onOpenResumes={() => setDrawer("resumes")}
            onSubmit={() => void submit()}
          />
          {loadedUsage.error && (
            <p className="usage-details">Usage is unavailable.</p>
          )}
          {usage && usage.conversation.calls > 0 && (
            <UsageDetails
              label="This conversation"
              totals={usage.conversation}
              stages={usage.stages}
            />
          )}
        </div>
      </section>

      {drawer && (
        <ContextDrawer
          tab={drawer}
          jobCount={searches[0]?.jobs.length ?? 0}
          onTab={setDrawer}
          onClose={() => setDrawer(null)}
        >
          {drawer === "sources" && (
            <SourcesPanel
              sources={sources}
              forOneAnswer={sourceMessageId !== null}
              onShowAll={() => setSourceMessageId(null)}
            />
          )}
          {drawer === "resumes" && (
            <ResumePanel
              career={career}
              busy={pending || threadLoading}
              onDelete={(resume) =>
                setConfirmation({
                  title: "Delete this resume?",
                  description:
                    resume.filename +
                    ", its extracted profile and its job results will be permanently deleted.",
                  action: "Delete resume",
                  run: () => career.remove(resume.id),
                })
              }
            />
          )}
          {drawer === "jobs" && <JobsPanel career={career} />}
        </ContextDrawer>
      )}
      <ConfirmDialog
        confirmation={confirmation}
        onClose={() => setConfirmation(undefined)}
      />
    </main>
  );
}

function Welcome({
  disabled,
  onPrompt,
}: {
  disabled: boolean;
  onPrompt: (prompt: string) => void;
}) {
  return (
    <div className="welcome">
      <span className="intro-icon">
        <Icon name="brand" size={31} />
      </span>
      <h2>What’s on your mind?</h2>
      <p>Ask a question about Alumnx AI Labs or its programs.</p>
      <div className="quick-prompts">
        {prompts.map((prompt) => (
          <button
            key={prompt}
            disabled={disabled}
            onClick={() => onPrompt(prompt)}
          >
            <span>{prompt}</span>
            <Icon name="open" size={15} />
          </button>
        ))}
      </div>
    </div>
  );
}

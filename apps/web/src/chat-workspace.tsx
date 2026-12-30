import type { Session, SupabaseClient } from "@supabase/supabase-js";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Brand, Icon } from "./icons";
import {
  createChatApi,
  type ChatMessage,
  type Conversation,
} from "./lib/chat-api";

const prompts = ["What is Alumnx AI Labs?", "What programs are available?"];
const shortDate = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
});

function readableError(error: unknown) {
  return error instanceof Error
    ? error.message
    : "The request failed. Try again.";
}

export function ChatWorkspace({
  session,
  client,
}: {
  session: Session;
  client: SupabaseClient;
}) {
  const api = useMemo(
    () => createChatApi(session.access_token),
    [session.access_token],
  );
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
  const [actionError, setActionError] = useState("");
  const [desktopHistory, setDesktopHistory] = useState(true);
  const [mobileHistory, setMobileHistory] = useState(false);
  const [drawer, setDrawer] = useState<"resumes" | "sources" | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const activeId = active?.id;
  const drawerOpen = drawer !== null;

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

  useEffect(() => {
    if (viewport.current)
      viewport.current.scrollTop = viewport.current.scrollHeight;
  }, [messages]);

  function selectThread(thread: Conversation) {
    setMobileHistory(false);
    if (thread.id === activeId) return;
    setActive(thread);
    setMessages([]);
    setThreadLoading(true);
    setThreadError("");
    setActionError("");
    setDraft("");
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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (pending || threadLoading || threadError || !text) return;
    setPending(true);
    setActionError("");
    try {
      const thread = active ?? (await api.newConversation(text.slice(0, 80)));
      if (!active) {
        setActive(thread);
        setHistory((previous) => [thread, ...previous]);
      }

      const turn = await api.send(thread.id, text);
      setMessages((previous) => [
        ...new Map(
          [...previous, ...turn].map((entry) => [entry.id, entry]),
        ).values(),
      ]);
      setDraft("");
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
    } finally {
      setPending(false);
    }
  }

  async function signOut() {
    try {
      const { error } = await client.auth.signOut();
      if (error) setActionError(error.message);
    } catch {
      setActionError("Could not sign out. Try again.");
    }
  }

  function keyboardSubmit(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  const sources = [
    ...new Map(
      messages
        .flatMap((entry) => entry.citations)
        .map((entry) => [entry.chunkId, entry]),
    ).values(),
  ];
  const email = session.user.email;
  const initials = (email?.split("@")[0]?.slice(0, 2) || "AI").toUpperCase();

  return (
    <main
      className="workspace"
      data-desktop-history={desktopHistory}
      data-mobile-history={mobileHistory}
      data-drawer={!!drawer}
    >
      {mobileHistory && (
        <button
          className="scrim history-scrim"
          aria-label="Close history"
          onClick={() => setMobileHistory(false)}
        />
      )}
      <aside
        id="conversation-history"
        className="history-panel"
        aria-label="Conversation history"
      >
        <div className="history-top">
          <Brand />
          <button
            className="icon-button mobile-close"
            aria-label="Close history"
            onClick={() => setMobileHistory(false)}
          >
            <Icon name="close" />
          </button>
        </div>
        <button
          className="new-button"
          onClick={() => void newThread()}
          disabled={pending}
        >
          <Icon name="plus" />
          New conversation
        </button>
        <h2 className="pane-caption">Conversations</h2>
        <nav className="history-list" aria-label="Conversations">
          {historyLoading && (
            <p className="pane-note" role="status">
              Loading history…
            </p>
          )}
          {historyError && (
            <div className="pane-note" role="alert">
              <p>{historyError}</p>
              <button
                className="text-button"
                onClick={() => {
                  setHistoryLoading(true);
                  setHistoryError("");
                  setHistoryAttempt((value) => value + 1);
                }}
              >
                Retry
              </button>
            </div>
          )}
          {!historyLoading && !historyError && history.length === 0 && (
            <p className="pane-note">No conversations yet.</p>
          )}
          {history.map((thread) => (
            <button
              className="history-item"
              key={thread.id}
              onClick={() => selectThread(thread)}
              disabled={pending}
              aria-current={thread.id === activeId ? "true" : undefined}
            >
              <Icon name="chat" size={15} />
              <span>{thread.title}</span>
              <time dateTime={thread.updatedAt}>
                {shortDate.format(new Date(thread.updatedAt))}
              </time>
            </button>
          ))}
        </nav>
        <button
          className="library-button"
          onClick={() => {
            setDrawer("resumes");
            setMobileHistory(false);
          }}
        >
          <Icon name="note" />
          Resume library
        </button>
        <div className="account">
          <span className="avatar">{initials}</span>
          <span title={email}>{email ?? "Signed in"}</span>
          <button
            className="icon-button"
            aria-label="Sign out"
            title="Sign out"
            onClick={() => void signOut()}
          >
            <Icon name="exit" size={17} />
          </button>
        </div>
      </aside>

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
          <button
            className="icon-button"
            aria-label={drawer ? "Hide context" : "Show context"}
            aria-controls="chat-context"
            aria-expanded={!!drawer}
            title="Context"
            onClick={() => setDrawer(drawer ? null : "sources")}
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
          {!threadLoading && !threadError && messages.length === 0 && (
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
                    disabled={pending}
                    onClick={() => {
                      setDraft(prompt);
                      input.current?.focus();
                    }}
                  >
                    <span>{prompt}</span>
                    <Icon name="open" size={15} />
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.length > 0 && (
            <ol
              className="message-list"
              aria-label="Messages"
              aria-live="polite"
            >
              {messages.map((entry) => (
                <li
                  className="turn"
                  data-assistant={entry.author === "ASSISTANT"}
                  key={entry.id}
                >
                  {entry.author === "ASSISTANT" && <Brand short />}
                  <div className="turn-content">
                    <span className="turn-label">
                      {entry.author === "ASSISTANT" ? "Alumnx AI" : "You"}
                    </span>
                    <p>{entry.text}</p>
                    {entry.citations.length > 0 && (
                      <button
                        className="text-button"
                        onClick={() => setDrawer("sources")}
                      >
                        View sources
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
        <div className="composer-wrap">
          {actionError && (
            <p className="notice composer-notice" role="alert">
              {actionError}
            </p>
          )}
          {pending && (
            <p className="composer-status" role="status">
              Saving to your workspace…
            </p>
          )}
          <form className="composer" onSubmit={(event) => void submit(event)}>
            <textarea
              ref={input}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={keyboardSubmit}
              aria-label="Message"
              placeholder="Ask about Alumnx AI…"
              rows={2}
              maxLength={8000}
              disabled={pending}
            />
            <div className="composer-actions">
              <button
                className="icon-button"
                type="button"
                title="Attach a resume"
                aria-label="Attach a resume"
                onClick={() => setDrawer("resumes")}
              >
                <Icon name="attach" size={18} />
              </button>
              <button
                className="send-button"
                type="submit"
                title="Send message"
                aria-label="Send message"
                disabled={
                  pending || threadLoading || !!threadError || !draft.trim()
                }
              >
                <Icon name="send" size={19} />
              </button>
            </div>
          </form>
        </div>
      </section>

      {drawer && (
        <>
          <button
            className="scrim context-scrim"
            aria-label="Close context"
            onClick={() => setDrawer(null)}
          />
          <aside
            id="chat-context"
            className="context-panel"
            aria-label="Conversation context"
          >
            <header className="context-head">
              <h2>Context</h2>
              <button
                className="icon-button"
                aria-label="Close context"
                onClick={() => setDrawer(null)}
              >
                <Icon name="close" />
              </button>
            </header>
            <div className="context-tabs" aria-label="Context section">
              <button
                aria-pressed={drawer === "sources"}
                onClick={() => setDrawer("sources")}
              >
                Sources
              </button>
              <button
                aria-pressed={drawer === "resumes"}
                onClick={() => setDrawer("resumes")}
              >
                Resumes
              </button>
            </div>
            {drawer === "resumes" ? (
              <div className="context-empty">
                <Icon name="note" size={26} />
                <h3>Resume library</h3>
                <p>Resume uploads and job search are not available yet.</p>
              </div>
            ) : sources.length === 0 ? (
              <div className="context-empty">
                <Icon name="note" size={26} />
                <h3>No sources yet</h3>
                <p>Sources from answers appear here.</p>
              </div>
            ) : (
              <ul className="source-list">
                {sources.map((source) => (
                  <li key={source.chunkId}>
                    <a href={source.sourceUrl} target="_blank" rel="noreferrer">
                      {source.headingPath.join(" / ") || "Source"}{" "}
                      <Icon name="open" size={14} />
                    </a>
                    <p>{source.excerpt}</p>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </>
      )}
    </main>
  );
}

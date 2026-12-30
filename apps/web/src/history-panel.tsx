import { Brand, Icon } from "./icons";
import type { Conversation } from "./lib/chat-api";

const shortDate = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
});

export function HistoryPanel({
  history,
  loading,
  error,
  activeId,
  busy,
  email,
  showDashboard,
  onRetry,
  onClose,
  onNew,
  onSelect,
  onOpenResumes,
  onDeleteAccount,
  onSignOut,
}: {
  history: Conversation[];
  loading: boolean;
  error: string;
  activeId: string | undefined;
  busy: boolean;
  email: string | undefined;
  showDashboard: boolean;
  onRetry: () => void;
  onClose: () => void;
  onNew: () => void;
  onSelect: (thread: Conversation) => void;
  onOpenResumes: () => void;
  onDeleteAccount?: () => void;
  onSignOut: () => void;
}) {
  const initials = (email?.split("@")[0]?.slice(0, 2) || "AI").toUpperCase();

  return (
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
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </div>
      <button className="new-button" onClick={onNew} disabled={busy}>
        <Icon name="plus" />
        New conversation
      </button>
      <h2 className="pane-caption">Conversations</h2>
      <nav className="history-list" aria-label="Conversations">
        {loading && (
          <p className="pane-note" role="status">
            Loading history…
          </p>
        )}
        {error && (
          <div className="pane-note" role="alert">
            <p>{error}</p>
            <button className="text-button" onClick={onRetry}>
              Retry
            </button>
          </div>
        )}
        {!loading && !error && history.length === 0 && (
          <p className="pane-note">No conversations yet.</p>
        )}
        {history.map((thread) => (
          <button
            className="history-item"
            key={thread.id}
            onClick={() => onSelect(thread)}
            disabled={busy}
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
      <button className="library-button" onClick={onOpenResumes}>
        <Icon name="note" />
        Resume library
      </button>
      {showDashboard && (
        <a className="library-button dashboard-link" href="#/dashboard">
          <Icon name="chart" />
          Dashboard
        </a>
      )}
      <div className="account">
        <span className="avatar">{initials}</span>
        <span title={email}>{email ?? "Signed in"}</span>
        <button
          className="icon-button"
          aria-label="Sign out"
          title="Sign out"
          onClick={onSignOut}
        >
          <Icon name="exit" size={17} />
        </button>
      </div>
      {onDeleteAccount && (
        <button
          className="text-button delete-account"
          onClick={onDeleteAccount}
        >
          Delete account
        </button>
      )}
    </aside>
  );
}

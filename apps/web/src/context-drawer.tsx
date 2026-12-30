import type { ReactNode } from "react";
import { Icon } from "./icons";
import type { Citation } from "./lib/chat-api";

export type DrawerTab = "sources" | "resumes" | "jobs";

export function ContextDrawer({
  tab,
  jobCount,
  onTab,
  onClose,
  children,
}: {
  tab: DrawerTab;
  jobCount: number;
  onTab: (tab: DrawerTab) => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const tabs: { value: DrawerTab; label: string }[] = [
    { value: "sources", label: "Sources" },
    { value: "resumes", label: "Resumes" },
    { value: "jobs", label: jobCount ? `Jobs (${jobCount})` : "Jobs" },
  ];

  return (
    <>
      <button
        className="scrim context-scrim"
        aria-label="Close context"
        onClick={onClose}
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
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </header>
        <div className="context-tabs" role="group" aria-label="Context section">
          {tabs.map(({ value, label }) => (
            <button
              key={value}
              aria-pressed={tab === value}
              onClick={() => onTab(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="context-body">{children}</div>
      </aside>
    </>
  );
}

export function SourcesPanel({
  sources,
  forOneAnswer,
  onShowAll,
}: {
  sources: Citation[];
  forOneAnswer: boolean;
  onShowAll: () => void;
}) {
  const unique = [
    ...new Map(sources.map((source) => [source.chunkId, source])).values(),
  ];
  if (unique.length === 0)
    return (
      <div className="context-empty">
        <Icon name="note" size={26} />
        <h3>No sources yet</h3>
        <p>Sources from answers appear here.</p>
      </div>
    );

  return (
    <>
      {forOneAnswer && (
        <p className="panel-note">
          Sources for the selected answer.{" "}
          <button className="text-button" onClick={onShowAll}>
            Show all sources
          </button>
        </p>
      )}
      <ul className="source-list">
        {unique.map((source) => (
          <li key={source.chunkId}>
            <a href={source.sourceUrl} target="_blank" rel="noreferrer">
              {source.headingPath.join(" / ") || "Source"}{" "}
              <Icon name="open" size={14} />
            </a>
            <p>{source.excerpt}</p>
          </li>
        ))}
      </ul>
    </>
  );
}

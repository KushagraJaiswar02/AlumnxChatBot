import { useState } from "react";
import { Brand } from "./icons";
import {
  readableError,
  type ChatMessage,
  type ConversationUsage,
  type FeedbackRating,
} from "./lib/chat-api";
import { Markdown } from "./markdown";
import { UsageDetails } from "./usage-readout";

const ratings: { value: FeedbackRating; label: string }[] = [
  { value: "HAPPY", label: "Happy" },
  { value: "NEUTRAL", label: "Neutral" },
  { value: "NOT_HAPPY", label: "Not happy" },
];

function FeedbackButtons({
  selected,
  onRate,
}: {
  selected: FeedbackRating | null;
  onRate: (rating: FeedbackRating) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function rate(rating: FeedbackRating) {
    if (saving || rating === selected) return;
    setSaving(true);
    setError("");
    try {
      await onRate(rating);
    } catch (failure) {
      setError("Your rating was not saved. " + readableError(failure));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="feedback">
      <div role="group" aria-label="Rate this answer" aria-busy={saving}>
        {ratings.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={selected === value}
            onClick={() => void rate(value)}
          >
            {label}
          </button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export function MessageList({
  messages,
  usage,
  pendingText,
  onShowSources,
  onRate,
}: {
  messages: ChatMessage[];
  usage?: ConversationUsage;
  pendingText: string;
  onShowSources: (messageId: string) => void;
  onRate: (messageId: string, rating: FeedbackRating) => Promise<void>;
}) {
  const last = messages.at(-1);
  const pendingIsSaved = last?.author === "USER" && last.text === pendingText;

  return (
    <ol className="message-list" aria-label="Messages" aria-live="polite">
      {messages.map((entry, index) =>
        entry.author === "USER" ? (
          <UserTurn key={entry.id} text={entry.text} />
        ) : (
          <li className="turn" data-assistant key={entry.id}>
            <Brand short />
            <div className="turn-content">
              <span className="turn-label">Alumnx AI</span>
              <div className="answer">
                <Markdown text={entry.text} />
              </div>
              {entry.citations.length > 0 && (
                <button
                  className="text-button"
                  onClick={() => onShowSources(entry.id)}
                >
                  View sources ({entry.citations.length})
                </button>
              )}
              <FeedbackButtons
                selected={entry.feedback}
                onRate={(rating) => onRate(entry.id, rating)}
              />
              <AnswerUsage usage={usage} questionId={messages[index - 1]?.id} />
            </div>
          </li>
        ),
      )}
      {pendingText && !pendingIsSaved && <UserTurn text={pendingText} />}
      {pendingText && (
        <li className="turn" data-assistant>
          <Brand short />
          <div className="turn-content">
            <span className="turn-label">Alumnx AI</span>
            <p className="muted">Checking the knowledge base…</p>
          </div>
        </li>
      )}
    </ol>
  );
}

function AnswerUsage({
  usage,
  questionId,
}: {
  usage: ConversationUsage | undefined;
  questionId: string | undefined;
}) {
  const query = usage?.queries.find((entry) => entry.messageId === questionId);
  if (!usage || !query) return null;
  return (
    <UsageDetails
      label="This answer"
      totals={query.usage}
      stages={usage.stages.filter((entry) => entry.messageId === questionId)}
    />
  );
}

function UserTurn({ text }: { text: string }) {
  return (
    <li className="turn">
      <div className="turn-content">
        <span className="turn-label">You</span>
        <p>{text}</p>
      </div>
    </li>
  );
}

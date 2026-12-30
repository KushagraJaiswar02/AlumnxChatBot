import type { FormEvent, KeyboardEvent, RefObject } from "react";
import { Icon } from "./icons";
import type { Job } from "./lib/chat-api";

function jobPrompts(count: number) {
  const target = count === 1 ? "this job" : "these jobs";
  return [
    "What skill gaps do I have for " + target + "?",
    "How can I improve my resume for " + target + "?",
    "Help me prepare for interviews for " + target + ".",
    ...(count > 1 ? ["Compare these jobs for me."] : []),
  ];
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

export function Composer({
  input,
  draft,
  attached,
  pending,
  blocked,
  onDraft,
  onDetach,
  onOpenResumes,
  onSubmit,
}: {
  input: RefObject<HTMLTextAreaElement | null>;
  draft: string;
  attached: Job[];
  pending: boolean;
  blocked: boolean;
  onDraft: (text: string) => void;
  onDetach: (job: Job) => void;
  onOpenResumes: () => void;
  onSubmit: () => void;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit();
  }

  return (
    <>
      {attached.length > 0 && (
        <div className="attachments">
          <ul aria-label="Attached jobs">
            {attached.map((job) => (
              <li key={job.id}>
                <span>
                  {job.title}
                  {job.company && " · " + job.company}
                </span>
                <button
                  type="button"
                  aria-label={"Remove " + job.title + " from chat"}
                  disabled={pending}
                  onClick={() => onDetach(job)}
                >
                  <Icon name="close" size={14} />
                </button>
              </li>
            ))}
          </ul>
          <div className="job-prompts" aria-label="Suggested questions">
            {jobPrompts(attached.length).map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={pending}
                onClick={() => {
                  onDraft(prompt);
                  input.current?.focus();
                }}
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      )}
      <form className="composer" onSubmit={submit}>
        <textarea
          ref={input}
          value={draft}
          onChange={(event) => onDraft(event.target.value)}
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
            onClick={onOpenResumes}
          >
            <Icon name="attach" size={18} />
          </button>
          <button
            className="send-button"
            type="submit"
            title="Send message"
            aria-label="Send message"
            disabled={pending || blocked || !draft.trim()}
          >
            <Icon name="send" size={19} />
          </button>
        </div>
      </form>
    </>
  );
}

import { useRef, type FormEvent } from "react";
import { Badge } from "./components/ui/badge";
import { Button } from "./components/ui/button";
import { Icon } from "./icons";
import type { JobPreferences, Resume } from "./lib/chat-api";
import type { Career } from "./use-career";

const uploadedDate = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
});

const profileSections = [
  ["skills", "Skills"],
  ["experience", "Experience"],
  ["education", "Education"],
  ["qualifications", "Qualifications"],
  ["projects", "Projects"],
] as const;

const statusLabels = {
  PROCESSING: "Processing",
  READY: "Ready",
  FAILED: "Could not be read",
};

export function readPreferences(form: FormData): JobPreferences | undefined {
  const text = (name: string) =>
    String(form.get(name) ?? "").trim() || undefined;
  const technologies = text("technologies")
    ?.split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  const preferences = {
    role: text("role"),
    location: text("location"),
    workMode: text("workMode"),
    workEnvironment: text("workEnvironment"),
    technologies: technologies?.length ? technologies : undefined,
  };
  return Object.values(preferences).some(Boolean) ? preferences : undefined;
}

export function ResumePanel({
  career,
  busy,
  onDelete,
}: {
  career: Career;
  busy: boolean;
  onDelete: (resume: Resume) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const { data, error, loading, reload } = career.resumes;

  return (
    <div className="panel-stack">
      <div className="upload-box">
        <p>Upload a PDF, DOC, or DOCX file, up to 10 MB.</p>
        <input
          ref={picker}
          type="file"
          hidden
          aria-label="Resume file"
          accept=".pdf,.doc,.docx"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void career.upload(file);
          }}
        />
        <Button
          size="sm"
          disabled={busy || !!career.uploading}
          onClick={() => picker.current?.click()}
        >
          <Icon name="attach" size={16} />
          {career.uploading ? "Uploading…" : "Upload resume"}
        </Button>
        {career.uploading && (
          <p role="status">
            Uploading and reading {career.uploading}. This can take a minute.
          </p>
        )}
        {career.uploadError && (
          <p className="notice" role="alert">
            {career.uploadError}
          </p>
        )}
      </div>

      {loading && !data && (
        <p className="panel-note" role="status">
          Loading resumes…
        </p>
      )}
      {error && (
        <div className="notice" role="alert">
          <p>{error}</p>
          <button className="text-button" onClick={reload}>
            Retry
          </button>
        </div>
      )}
      {data?.length === 0 && !career.uploading && (
        <p className="panel-note">
          No resumes yet. Upload one to see its profile and look for jobs.
        </p>
      )}
      {data && data.length > 0 && (
        <ul className="card-list" aria-label="Your resumes">
          {data.map((resume) => (
            <ResumeCard
              key={resume.id}
              resume={resume}
              career={career}
              busy={busy}
              onDelete={() => onDelete(resume)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function ResumeCard({
  resume,
  career,
  busy,
  onDelete,
}: {
  resume: Resume;
  career: Career;
  busy: boolean;
  onDelete: () => void;
}) {
  const searching = career.searchingResumeId === resume.id;
  const error =
    career.searchError?.resumeId === resume.id
      ? career.searchError.message
      : "";

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void career.search(
      resume.id,
      readPreferences(new FormData(event.currentTarget)),
    );
  }

  return (
    <li className="panel-card">
      <h3>{resume.filename}</h3>
      <div className="card-meta">
        <Badge
          variant={
            resume.status === "READY"
              ? "accent"
              : resume.status === "FAILED"
                ? "warning"
                : "outline"
          }
        >
          {statusLabels[resume.status]}
        </Badge>
        <time dateTime={resume.createdAt}>
          {uploadedDate.format(new Date(resume.createdAt))}
        </time>
      </div>

      {resume.status === "PROCESSING" && (
        <button
          className="text-button"
          disabled={career.resumes.loading}
          onClick={career.resumes.reload}
        >
          Check status
        </button>
      )}
      {resume.status === "FAILED" && (
        <p>
          We could not read this file. Upload a version with selectable text.
        </p>
      )}
      {resume.profile && (
        <details>
          <summary>Profile</summary>
          <ResumeProfile profile={resume.profile} />
        </details>
      )}
      {resume.status === "READY" && (
        <form className="job-form" onSubmit={search}>
          <details>
            <summary>Job preferences (optional)</summary>
            <PreferenceFields />
          </details>
          <Button
            type="submit"
            size="sm"
            disabled={busy || !!career.searchingResumeId}
          >
            {searching ? "Searching…" : "Find relevant jobs"}
          </Button>
          {searching && (
            <p role="status">Searching listings and comparing them.</p>
          )}
          {error && (
            <p className="notice" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
      <button
        className="text-button"
        aria-label={"Delete " + resume.filename}
        disabled={busy || searching}
        onClick={onDelete}
      >
        Delete resume
      </button>
    </li>
  );
}

function ResumeProfile({
  profile,
}: {
  profile: NonNullable<Resume["profile"]>;
}) {
  return (
    <dl className="profile">
      {profileSections.map(([key, label]) => (
        <div key={key}>
          <dt>{label}</dt>
          {profile[key].length === 0 ? (
            <dd>Not found in this resume</dd>
          ) : (
            profile[key].map((entry, index) => <dd key={index}>{entry}</dd>)
          )}
        </div>
      ))}
    </dl>
  );
}

const preferenceFields = [
  ["role", "Role", "Data analyst"],
  ["location", "Location", "Hyderabad"],
  ["workMode", "Work mode", "Remote"],
  ["workEnvironment", "Work environment", "Startup"],
  ["technologies", "Technologies, separated by commas", "Python, SQL"],
] as const;

function PreferenceFields() {
  return (
    <div className="preference-fields">
      {preferenceFields.map(([name, label, example]) => (
        <label key={name}>
          {label}
          <input
            name={name}
            placeholder={"e.g. " + example}
            maxLength={name === "technologies" ? 1000 : 160}
          />
        </label>
      ))}
    </div>
  );
}

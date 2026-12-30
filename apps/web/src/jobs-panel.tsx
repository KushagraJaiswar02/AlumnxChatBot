import { Badge } from "./components/ui/badge";
import { Icon, type IconName } from "./icons";
import type { Job, JobSearch } from "./lib/chat-api";
import { humanize } from "./lib/format";
import { maxAttachedJobs, type Career } from "./use-career";

const labels: Record<
  Job["label"],
  { text: string; icon: IconName; variant: "default" | "accent" | "outline" }
> = {
  STRONG_MATCH: { text: "Strong match", icon: "check", variant: "default" },
  POSSIBLE_MATCH: {
    text: "Possible match",
    icon: "partial",
    variant: "accent",
  },
  STRETCH_ROLE: { text: "Stretch role", icon: "stretch", variant: "outline" },
  UNKNOWN: { text: "Fit unknown", icon: "unknown", variant: "outline" },
};

const dateTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

function score(value: number | null) {
  return value === null ? "Unknown" : Math.round(value) + " / 100";
}

export function JobsPanel({ career }: { career: Career }) {
  const { data, error, loading, reload } = career.searches;
  const [newest, ...older] = data ?? [];
  const resumeName = (search: JobSearch) =>
    career.resumes.data?.find((entry) => entry.id === search.resumeId)
      ?.filename ?? "Resume";

  return (
    <div className="panel-stack">
      {loading && !data && (
        <p className="panel-note" role="status">
          Loading jobs…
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
      {data && !newest && (
        <div className="context-empty no-margin">
          <Icon name="note" size={26} />
          <h3>No job searches yet</h3>
          <p>
            Choose “Find relevant jobs” on a resume to see ranked listings here.
          </p>
        </div>
      )}
      {newest && (
        <>
          <p className="panel-note">
            Fit scores compare resume evidence with the listing. They are not a
            chance of selection.
          </p>
          <SearchHeading search={newest} resumeName={resumeName(newest)} />
          <JobList search={newest} career={career} />
        </>
      )}
      {older.map((search) => (
        <details key={search.id} className="older-search">
          <summary>
            Earlier search:{" "}
            <SearchHeading search={search} resumeName={resumeName(search)} />
          </summary>
          <JobList search={search} career={career} />
        </details>
      ))}
    </div>
  );
}

function SearchHeading({
  search,
  resumeName,
}: {
  search: JobSearch;
  resumeName: string;
}) {
  return (
    <span className="search-heading">
      {resumeName} ·{" "}
      <time dateTime={search.createdAt}>
        {dateTime.format(new Date(search.createdAt))}
      </time>
    </span>
  );
}

function JobList({ search, career }: { search: JobSearch; career: Career }) {
  if (search.jobs.length === 0)
    return (
      <p className="panel-note">
        This search found no listings. Try different preferences.
      </p>
    );
  return (
    <ol className="card-list" aria-label="Ranked jobs">
      {search.jobs.map((job) => (
        <JobCard key={job.id} job={job} career={career} />
      ))}
    </ol>
  );
}

function JobCard({ job, career }: { job: Job; career: Career }) {
  const label = labels[job.label];
  const attached = career.attached.some((entry) => entry.id === job.id);
  const full = !attached && career.attached.length >= maxAttachedJobs;

  return (
    <li className="panel-card">
      <Badge variant={label.variant}>
        <Icon name={label.icon} size={13} />
        {label.text}
      </Badge>
      <h3>{job.title}</h3>
      <p>{job.company ?? "Company not listed"}</p>
      <dl className="scores">
        <div>
          <dt>Objective fit</dt>
          <dd>{score(job.objectiveScore)}</dd>
        </div>
        <div>
          <dt>Preference fit</dt>
          <dd>{score(job.preferenceScore)}</dd>
        </div>
      </dl>
      <SkillList title="Matched skills" skills={job.matchedSkills} />
      <SkillList
        title="Not evidenced in your resume"
        skills={job.missingSkills}
      />
      <details>
        <summary>Details</summary>
        <JobDetails job={job} />
      </details>
      <button
        type="button"
        className="attach-toggle"
        aria-pressed={attached}
        aria-label={"Attach " + job.title + " to chat"}
        disabled={full}
        title={full ? "You can attach up to 10 jobs." : undefined}
        onClick={() => career.toggleAttached(job)}
      >
        <Icon name={attached ? "check" : "attach"} size={15} />
        {attached ? "Attached to chat" : "Attach to chat"}
      </button>
    </li>
  );
}

function SkillList({ title, skills }: { title: string; skills: string[] }) {
  if (skills.length === 0) return null;
  return (
    <div className="skills">
      <h4>{title}</h4>
      <ul>
        {skills.map((skill) => (
          <li key={skill}>{skill}</li>
        ))}
      </ul>
    </div>
  );
}

function JobDetails({ job }: { job: Job }) {
  return (
    <div className="job-details">
      <p>{job.explanation}</p>
      <dl>
        {Object.entries(job.breakdown).map(([criterion, value]) => (
          <div key={criterion}>
            <dt>{humanize(criterion)}</dt>
            <dd>{score(value)}</dd>
          </div>
        ))}
        <div>
          <dt>Location</dt>
          <dd>{job.location || "Not listed"}</dd>
        </div>
        <div>
          <dt>Compensation</dt>
          <dd>{job.compensation || "Not listed"}</dd>
        </div>
        <div>
          <dt>Listing retrieved</dt>
          <dd>
            <time dateTime={job.sourceTimestamp}>
              {dateTime.format(new Date(job.sourceTimestamp))}
            </time>
          </dd>
        </div>
      </dl>
      <h4>Description</h4>
      <p className="job-description">{job.description ?? "Not listed"}</p>
      {job.sourceUrl && (
        <a
          className="text-button"
          href={job.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open original listing <Icon name="open" size={14} />
        </a>
      )}
    </div>
  );
}

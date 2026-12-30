import { useCallback, useMemo, useState } from "react";
import type { Analytics, DashboardApi, DateRange } from "../lib/dashboard-api";
import { formatCost, formatCount, formatDuration } from "../lib/format";
import { useLoad } from "../lib/use-load";
import { CountChart, TrendChart } from "./charts";
import { DateFilter } from "./date-filter";
import { dailyTrend, lastDays } from "./date-range";
import { LoadState } from "./load-state";
import { UsageSection } from "./usage-section";

const categoryLabels = {
  COMPANY: "Company",
  ADMISSIONS: "Admissions",
  RESUME: "Resume",
  JOB_SEARCH: "Job search",
  CAREER: "Career",
  OTHER: "Other",
};
const feedbackLabels = {
  HAPPY: "Happy",
  NEUTRAL: "Neutral",
  NOT_HAPPY: "Not happy",
};
const sentimentLabels = {
  POSITIVE: "Positive",
  NEUTRAL: "Neutral",
  NEGATIVE: "Negative",
  UNKNOWN: "Uncertain",
};

const activityTime = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

function countRows<K extends string>(
  labels: Record<K, string>,
  counts: Partial<Record<K, number>>,
) {
  return (Object.keys(labels) as K[]).map((key) => ({
    label: labels[key],
    count: counts[key] ?? 0,
  }));
}

export function AnalyticsView({ api }: { api: DashboardApi }) {
  const [range, setRange] = useState(() => lastDays(30));
  const overview = useLoad(
    useCallback(
      async (signal: AbortSignal) => ({
        range,
        analytics: await api.overview(range, signal),
      }),
      [api, range],
    ),
  );

  return (
    <>
      <DateFilter range={range} onChange={setRange} />
      <LoadState state={overview} label="analytics">
        {(data) => <Overview data={data.analytics} range={data.range} />}
      </LoadState>
      <UsageSection api={api} range={range} />
    </>
  );
}

function Overview({ data, range }: { data: Analytics; range: DateRange }) {
  const trend = useMemo(() => dailyTrend(data.trends, range), [data, range]);
  const isEmpty =
    data.conversations === 0 && data.queries === 0 && data.usage.calls === 0;

  return (
    <>
      <Metrics data={data} />
      {isEmpty ? (
        <p className="empty-card">
          No activity in this date range. Choose a wider range to see charts.
        </p>
      ) : (
        <div className="chart-grid">
          <CountChart
            title="Question categories"
            description="What people asked about."
            empty="No questions have been categorized in this date range."
            unit="Questions"
            color="var(--chart-1)"
            data={countRows(categoryLabels, data.categories)}
          />
          <CountChart
            title="User feedback"
            description={
              "Ratings chosen by users. Unrated answers: " +
              formatCount(data.unratedResponses) +
              "."
            }
            empty="No answers have been rated in this date range."
            unit="Ratings"
            color="var(--chart-1)"
            data={countRows(feedbackLabels, data.feedback)}
          />
          <CountChart
            title="Inferred sentiment (AI)"
            description="Estimated by AI from chat context. These are not user ratings."
            empty="No sentiment has been inferred in this date range."
            unit="Inferences"
            color="var(--chart-2)"
            data={countRows(sentimentLabels, data.inferredSentiment)}
          />
          <RecentActivity entries={data.recentActivity} />
          <TrendChart
            title="Tokens per day"
            description="Recorded tokens by UTC date. Days without a known value are blank."
            unit="Tokens"
            data={trend.map(({ date, totalTokens }) => ({
              date,
              value: totalTokens,
            }))}
            format={formatCount}
          />
          <TrendChart
            title="Estimated cost per day"
            description="US dollars by UTC date. Days without a known value are blank."
            unit="Estimated cost"
            data={trend.map(({ date, estimatedCostUsd }) => ({
              date,
              value: estimatedCostUsd,
            }))}
            format={formatCost}
            formatTick={(value) => "$" + Number(value.toPrecision(3))}
          />
        </div>
      )}
    </>
  );
}

function Metrics({ data }: { data: Analytics }) {
  const { usage, performance } = data;
  const metrics = [
    ["Conversations", formatCount(data.conversations)],
    ["Queries", formatCount(data.queries)],
    ["Input tokens", formatCount(usage.inputTokens)],
    ["Output tokens", formatCount(usage.outputTokens)],
    ["Total tokens", formatCount(usage.totalTokens)],
    ["Estimated cost", formatCost(usage.estimatedCostUsd)],
    ["Calls with missing usage", formatCount(usage.missingUsageCalls)],
    ["Average latency", formatDuration(performance.averageMs)],
    ["95th percentile latency", formatDuration(performance.p95Ms)],
    ["Failed calls", formatCount(performance.failedCalls)],
  ];
  return (
    <section aria-label="Key metrics">
      <dl className="metric-grid">
        {metrics.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {usage.missingUsageCalls > 0 && (
        <p className="status-note">
          Token and cost totals are partial.{" "}
          {formatCount(usage.missingUsageCalls)} of {formatCount(usage.calls)}{" "}
          calls did not report usage.
        </p>
      )}
    </section>
  );
}

function RecentActivity({ entries }: { entries: Analytics["recentActivity"] }) {
  return (
    <section className="chart-card" aria-labelledby="recent-activity">
      <h3 id="recent-activity">Recent activity</h3>
      {entries.length === 0 ? (
        <p className="chart-empty">No recent conversations.</p>
      ) : (
        <ul className="activity-list">
          {entries.map((entry) => (
            <li key={entry.conversationId}>
              <strong>{entry.owner}</strong>
              <span>
                {formatCount(entry.queries)}{" "}
                {entry.queries === 1 ? "query" : "queries"}
              </span>
              <time dateTime={entry.lastActiveAt}>
                {activityTime.format(new Date(entry.lastActiveAt))} UTC
              </time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

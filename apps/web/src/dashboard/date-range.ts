import type { Analytics, DateRange } from "../lib/dashboard-api";

const dayMs = 86_400_000;
const maxPlottedDays = 366;

function isoDay(time: number) {
  return new Date(time).toISOString().slice(0, 10);
}

// The range is inclusive, so 30 days ends today and starts 29 days earlier.
export function lastDays(days: number, now = Date.now()): DateRange {
  return { from: isoDay(now - (days - 1) * dayMs), to: isoDay(now) };
}

// Days without a record stay null, so the chart shows a gap and not a zero.
export function dailyTrend(trends: Analytics["trends"], range: DateRange) {
  const byDate = new Map(trends.map((entry) => [entry.date, entry.usage]));
  const start = Date.parse(range.from);
  const days = Math.round((Date.parse(range.to) - start) / dayMs) + 1;
  const dates =
    days <= maxPlottedDays
      ? Array.from({ length: days }, (_, index) =>
          isoDay(start + index * dayMs),
        )
      : [...byDate.keys()].sort();
  return dates.map((date) => ({
    date,
    totalTokens: byDate.get(date)?.totalTokens ?? null,
    estimatedCostUsd: byDate.get(date)?.estimatedCostUsd ?? null,
  }));
}

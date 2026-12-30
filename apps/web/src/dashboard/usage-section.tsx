import { useCallback, useState } from "react";
import { Table, TableCell, TableHead, TableRow } from "../components/ui/table";
import type {
  DashboardApi,
  DateRange,
  UsageGroup,
  UsageRow,
} from "../lib/dashboard-api";
import { formatCost, formatCount } from "../lib/format";
import { useLoad } from "../lib/use-load";
import { LoadState } from "./load-state";
import { sortUsage, type Sort, type SortKey } from "./sort-usage";

const groups: { value: UsageGroup; label: string }[] = [
  { value: "USER", label: "Per user" },
  { value: "CONVERSATION", label: "Per conversation" },
];

const columns: { key: SortKey; label: string }[] = [
  { key: "owner", label: "Owner" },
  { key: "queries", label: "Queries" },
  { key: "inputTokens", label: "Input tokens" },
  { key: "outputTokens", label: "Output tokens" },
  { key: "totalTokens", label: "Total tokens" },
  { key: "estimatedCostUsd", label: "Estimated cost" },
  { key: "calls", label: "Calls" },
  { key: "missingUsageCalls", label: "Missing usage" },
];

export function UsageSection({
  api,
  range,
}: {
  api: DashboardApi;
  range: DateRange;
}) {
  const [group, setGroup] = useState<UsageGroup>("USER");
  return (
    <section className="dashboard-section" aria-labelledby="usage-heading">
      <div className="section-head">
        <h2 id="usage-heading">Usage</h2>
        <div className="segmented" role="group" aria-label="Group usage">
          {groups.map(({ value, label }) => (
            <button
              key={value}
              aria-pressed={group === value}
              onClick={() => setGroup(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <UsageResults key={group} api={api} range={range} group={group} />
    </section>
  );
}

function UsageResults({
  api,
  range,
  group,
}: {
  api: DashboardApi;
  range: DateRange;
  group: UsageGroup;
}) {
  const usage = useLoad(
    useCallback(
      (signal: AbortSignal) => api.usage(range, group, signal),
      [api, range, group],
    ),
  );
  return (
    <LoadState state={usage} label="usage">
      {(rows) =>
        rows.length === 0 ? (
          <p className="empty-card">No usage in this date range.</p>
        ) : (
          <UsageTable rows={rows} group={group} />
        )
      }
    </LoadState>
  );
}

function UsageTable({ rows, group }: { rows: UsageRow[]; group: UsageGroup }) {
  const [sort, setSort] = useState<Sort>({
    key: "totalTokens",
    descending: true,
  });

  return (
    <div className="table-card">
      <Table label="Usage">
        <thead>
          <TableRow>
            {columns.map(({ key, label }) => (
              <TableHead
                key={key}
                aria-sort={
                  sort.key !== key
                    ? undefined
                    : sort.descending
                      ? "descending"
                      : "ascending"
                }
              >
                <button
                  className="sort-button"
                  onClick={() =>
                    setSort({
                      key,
                      descending:
                        sort.key === key ? !sort.descending : key !== "owner",
                    })
                  }
                >
                  {label}
                  <span aria-hidden="true">
                    {sort.key === key ? (sort.descending ? "↓" : "↑") : "↕"}
                  </span>
                </button>
              </TableHead>
            ))}
          </TableRow>
        </thead>
        <tbody>
          {sortUsage(rows, sort).map((row) => (
            <TableRow key={row.id} className="tabular-nums">
              <TableCell>
                {row.owner}
                {group === "CONVERSATION" && (
                  <small title={row.id}>
                    Conversation {row.id.slice(0, 8)}
                  </small>
                )}
              </TableCell>
              <TableCell>{formatCount(row.queries)}</TableCell>
              <TableCell>{formatCount(row.usage.inputTokens)}</TableCell>
              <TableCell>{formatCount(row.usage.outputTokens)}</TableCell>
              <TableCell>{formatCount(row.usage.totalTokens)}</TableCell>
              <TableCell>{formatCost(row.usage.estimatedCostUsd)}</TableCell>
              <TableCell>{formatCount(row.usage.calls)}</TableCell>
              <TableCell>{formatCount(row.usage.missingUsageCalls)}</TableCell>
            </TableRow>
          ))}
        </tbody>
      </Table>
      {rows.length >= 100 && (
        <p className="muted">
          Showing the 100 highest by total tokens. Others are not listed.
        </p>
      )}
    </div>
  );
}

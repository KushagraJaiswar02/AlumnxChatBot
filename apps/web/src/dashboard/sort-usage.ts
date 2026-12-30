import type { UsageRow } from "../lib/dashboard-api";

export type SortKey =
  | "owner"
  | "queries"
  | "inputTokens"
  | "outputTokens"
  | "totalTokens"
  | "estimatedCostUsd"
  | "calls"
  | "missingUsageCalls";

export type Sort = { key: SortKey; descending: boolean };

function valueOf(row: UsageRow, key: SortKey) {
  return key === "owner" || key === "queries" ? row[key] : row.usage[key];
}

// Unknown values stay at the end in both directions.
export function sortUsage(rows: UsageRow[], { key, descending }: Sort) {
  return [...rows].sort((left, right) => {
    const a = valueOf(left, key);
    const b = valueOf(right, key);
    if (a === null || b === null)
      return Number(a === null) - Number(b === null);
    const order =
      typeof a === "string"
        ? a.localeCompare(String(b))
        : Number(a) - Number(b);
    return descending ? -order : order;
  });
}

const number = new Intl.NumberFormat("en-US");

export function formatCount(value: number | null) {
  return value === null ? "Unknown" : number.format(value);
}

export function formatCost(value: number | null) {
  if (value === null) return "Unknown";
  if (value > 0 && value < 0.0001) return "<$0.0001";
  const digits = value > 0 && value < 0.01 ? 4 : 2;
  return (
    "$" +
    value.toLocaleString("en-US", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })
  );
}

export function formatDuration(milliseconds: number | null) {
  if (milliseconds === null) return "Unknown";
  return milliseconds < 1000
    ? Math.round(milliseconds) + " ms"
    : (milliseconds / 1000).toFixed(1) + " s";
}

export function usageSummary(usage: {
  totalTokens: number | null;
  estimatedCostUsd: number | null;
  missingUsageCalls: number;
}) {
  const tokens =
    usage.totalTokens === null
      ? "Tokens unknown"
      : formatCount(usage.totalTokens) + " tokens";
  const cost =
    usage.estimatedCostUsd === null
      ? "estimated cost unknown"
      : formatCost(usage.estimatedCostUsd) + " estimated cost";
  const partial = usage.missingUsageCalls > 0 ? " (partial)" : "";
  return tokens + " · " + cost + partial;
}

// Turns identifiers such as "ACCOUNT_SUSPENDED" or "hardConstraints" into words.
export function humanize(value: string) {
  const words = value
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_.:-]+/g, " ")
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

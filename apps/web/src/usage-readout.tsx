import type { ConversationUsage } from "./lib/chat-api";
import { formatCost, formatCount, humanize, usageSummary } from "./lib/format";

type Totals = ConversationUsage["conversation"];
type Stage = ConversationUsage["stages"][number];

// Adds up the stages of several questions. One unknown value makes that stage's sum partial, not zero.
export function combineStages(stages: Stage[]) {
  const add = (left: number | null, right: number | null) =>
    left === null ? right : right === null ? left : left + right;
  const combined = new Map<string, Totals>();
  for (const { stage, usage } of stages) {
    const sum = combined.get(stage);
    combined.set(
      stage,
      sum
        ? {
            inputTokens: add(sum.inputTokens, usage.inputTokens),
            outputTokens: add(sum.outputTokens, usage.outputTokens),
            totalTokens: add(sum.totalTokens, usage.totalTokens),
            estimatedCostUsd: add(sum.estimatedCostUsd, usage.estimatedCostUsd),
            calls: sum.calls + usage.calls,
            missingUsageCalls: sum.missingUsageCalls + usage.missingUsageCalls,
          }
        : usage,
    );
  }
  return [...combined].map(([stage, usage]) => ({ stage, usage }));
}

export function UsageDetails({
  label,
  totals,
  stages,
}: {
  label: string;
  totals: Totals;
  stages: Stage[];
}) {
  return (
    <details className="usage-details">
      <summary>
        {label}: {usageSummary(totals)}
      </summary>
      <div className="usage-table">
        <table>
          <thead>
            <tr>
              <th scope="col">Stage</th>
              <th scope="col">Input</th>
              <th scope="col">Output</th>
              <th scope="col">Cost</th>
            </tr>
          </thead>
          <tbody>
            {combineStages(stages).map(({ stage, usage }) => (
              <tr key={stage}>
                <th scope="row">{humanize(stage)}</th>
                <td>{formatCount(usage.inputTokens)}</td>
                <td>{formatCount(usage.outputTokens)}</td>
                <td>{formatCost(usage.estimatedCostUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

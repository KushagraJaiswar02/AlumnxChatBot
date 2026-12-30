import { Table, TableCell, TableHead, TableRow } from "../components/ui/table";
import type { AuditEntry } from "../lib/dashboard-api";
import { humanize } from "../lib/format";

const eventTime = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export function AuditTable({
  label,
  entries,
}: {
  label: string;
  entries: AuditEntry[];
}) {
  return (
    <div className="table-card">
      <Table label={label}>
        <thead>
          <TableRow>
            <TableHead>Time (UTC)</TableHead>
            <TableHead>Action</TableHead>
            <TableHead>By</TableHead>
            <TableHead>Account</TableHead>
            <TableHead>Reason or detail</TableHead>
            <TableHead>Result</TableHead>
          </TableRow>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <TableRow key={entry.id}>
              <TableCell className="whitespace-nowrap">
                <time dateTime={entry.createdAt}>
                  {eventTime.format(new Date(entry.createdAt))}
                </time>
              </TableCell>
              <TableCell>{humanize(entry.action)}</TableCell>
              <TableCell>{entry.actor ?? "Unknown"}</TableCell>
              <TableCell>{entry.target ?? entry.targetId ?? "None"}</TableCell>
              <TableCell className="min-w-48">
                {entry.detail ?? "None"}
              </TableCell>
              <TableCell>{entry.success ? "Succeeded" : "Failed"}</TableCell>
            </TableRow>
          ))}
        </tbody>
      </Table>
    </div>
  );
}

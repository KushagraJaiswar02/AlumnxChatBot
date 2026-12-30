import type { ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Table, TableCell, TableHead, TableRow } from "../components/ui/table";
import { formatCount } from "../lib/format";

const ink = { fill: "var(--muted)", fontSize: 12 };
const tooltipStyle = {
  border: "1px solid var(--line)",
  borderRadius: 8,
  background: "white",
  fontSize: 13,
};
const cursor = { fill: "var(--rail)" };

const chartDay = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const compact = new Intl.NumberFormat("en-US", { notation: "compact" });

function formatDay(date: unknown) {
  return chartDay.format(new Date(String(date)));
}

function ChartCard({
  title,
  description,
  empty,
  columns,
  rows,
  children,
}: {
  title: string;
  description: string;
  empty: string;
  columns: [string, string];
  rows: [string, string][];
  children: ReactNode;
}) {
  return (
    <figure className="chart-card">
      <figcaption>
        <h3>{title}</h3>
        <p>{description}</p>
      </figcaption>
      {rows.length === 0 ? (
        <p className="chart-empty">{empty}</p>
      ) : (
        <>
          {children}
          <details>
            <summary>View as table</summary>
            <Table label={title}>
              <thead>
                <TableRow>
                  <TableHead>{columns[0]}</TableHead>
                  <TableHead className="text-right">{columns[1]}</TableHead>
                </TableRow>
              </thead>
              <tbody>
                {rows.map(([name, value]) => (
                  <TableRow key={name}>
                    <TableCell>{name}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {value}
                    </TableCell>
                  </TableRow>
                ))}
              </tbody>
            </Table>
          </details>
        </>
      )}
    </figure>
  );
}

export function CountChart({
  title,
  description,
  empty,
  unit,
  color,
  data,
}: {
  title: string;
  description: string;
  empty: string;
  unit: string;
  color: string;
  data: { label: string; count: number }[];
}) {
  const hasData = data.some((entry) => entry.count > 0);
  return (
    <ChartCard
      title={title}
      description={description}
      empty={empty}
      columns={["Category", unit]}
      rows={
        hasData
          ? data.map((entry) => [entry.label, formatCount(entry.count)])
          : []
      }
    >
      <ResponsiveContainer width="100%" height={data.length * 38 + 8}>
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 48, bottom: 4, left: 0 }}
          title={title}
        >
          <XAxis type="number" hide allowDecimals={false} />
          <YAxis
            type="category"
            dataKey="label"
            width={92}
            tick={ink}
            tickLine={false}
            axisLine={{ stroke: "var(--line)" }}
          />
          <Tooltip cursor={cursor} contentStyle={tooltipStyle} />
          <Bar
            dataKey="count"
            name={unit}
            fill={color}
            barSize={18}
            minPointSize={1}
            radius={[0, 4, 4, 0]}
            isAnimationActive={false}
          >
            <LabelList dataKey="count" position="right" {...ink} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function TrendChart({
  title,
  description,
  unit,
  data,
  format,
  formatTick = (value) => compact.format(value),
}: {
  title: string;
  description: string;
  unit: string;
  data: { date: string; value: number | null }[];
  format: (value: number | null) => string;
  formatTick?: (value: number) => string;
}) {
  const known = data.filter((entry) => entry.value !== null);
  return (
    <ChartCard
      title={title}
      description={description}
      empty="No recorded values in this date range."
      columns={["Date (UTC)", unit]}
      rows={known.map((entry) => [entry.date, format(entry.value)])}
    >
      <ResponsiveContainer width="100%" height={230}>
        <BarChart
          data={data}
          margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
          title={title}
        >
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis
            dataKey="date"
            tickFormatter={formatDay}
            tick={ink}
            tickLine={false}
            axisLine={{ stroke: "var(--line)" }}
            minTickGap={24}
          />
          <YAxis
            width={56}
            tick={ink}
            tickFormatter={formatTick}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            cursor={cursor}
            contentStyle={tooltipStyle}
            labelFormatter={formatDay}
            formatter={(value) => format(Number(value))}
          />
          <Bar
            dataKey="value"
            name={unit}
            fill="var(--chart-1)"
            maxBarSize={24}
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

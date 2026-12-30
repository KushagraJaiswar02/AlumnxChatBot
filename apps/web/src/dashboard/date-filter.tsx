import { useState, type FormEvent } from "react";
import { dateFilter } from "@alumnx/shared";
import { Button } from "../components/ui/button";
import { NativeSelect } from "../components/ui/native-select";
import type { DateRange } from "../lib/dashboard-api";
import { lastDays } from "./date-range";

const presets = [7, 30, 90];

export function DateFilter({
  range,
  onChange,
}: {
  range: DateRange;
  onChange: (range: DateRange) => void;
}) {
  const [draft, setDraft] = useState(range);
  const [error, setError] = useState("");
  const preset = presets.find((days) => {
    const candidate = lastDays(days);
    return candidate.from === draft.from && candidate.to === draft.to;
  });

  function apply(next: DateRange) {
    const result = dateFilter.safeParse(next);
    if (!result.success) {
      setError(
        next.from && next.to
          ? "The end date must be on or after the start date."
          : "Enter both dates.",
      );
      return;
    }
    setError("");
    onChange(result.data);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    apply(draft);
  }

  return (
    <form className="date-filter" onSubmit={submit} noValidate>
      <label>
        Range
        <NativeSelect
          value={preset ?? "custom"}
          onChange={(event) => {
            if (event.target.value === "custom") return;
            const next = lastDays(Number(event.target.value));
            setDraft(next);
            apply(next);
          }}
        >
          {presets.map((days) => (
            <option key={days} value={days}>
              Last {days} days
            </option>
          ))}
          <option value="custom">Custom</option>
        </NativeSelect>
      </label>
      <label>
        From (UTC)
        <input
          type="date"
          value={draft.from}
          onChange={(event) => setDraft({ ...draft, from: event.target.value })}
        />
      </label>
      <label>
        To (UTC)
        <input
          type="date"
          value={draft.to}
          onChange={(event) => setDraft({ ...draft, to: event.target.value })}
        />
      </label>
      <Button type="submit" variant="outline">
        Apply dates
      </Button>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

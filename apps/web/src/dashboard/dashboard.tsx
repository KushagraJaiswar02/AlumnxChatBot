import { useMemo, useState } from "react";
import { Brand, Icon } from "../icons";
import type { Profile } from "../lib/chat-api";
import { createDashboardApi } from "../lib/dashboard-api";
import { AccountsView } from "./accounts-view";
import { AnalyticsView } from "./analytics-view";
import "./dashboard.css";

const views = [
  { value: "analytics", label: "Analytics" },
  { value: "accounts", label: "Accounts" },
] as const;

export default function Dashboard({
  accessToken,
  profile,
}: {
  accessToken: string;
  profile: Profile;
}) {
  const api = useMemo(() => createDashboardApi(accessToken), [accessToken]);
  const [view, setView] = useState<"analytics" | "accounts">("analytics");

  return (
    <main className="dashboard">
      <header className="dashboard-top">
        <Brand />
        <a className="text-button" href="#/">
          <Icon name="back" size={16} />
          Back to chat
        </a>
      </header>
      <div className="section-head">
        <h1>Dashboard</h1>
        <div className="segmented" role="group" aria-label="Dashboard section">
          {views.map(({ value, label }) => (
            <button
              key={value}
              aria-pressed={view === value}
              onClick={() => setView(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {view === "analytics" ? (
        <AnalyticsView api={api} />
      ) : (
        <AccountsView api={api} profile={profile} />
      )}
    </main>
  );
}

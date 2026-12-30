import { useCallback, useState, type FormEvent } from "react";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Dialog } from "../components/ui/dialog";
import { Table, TableCell, TableHead, TableRow } from "../components/ui/table";
import { readableError, type Profile } from "../lib/chat-api";
import type { DashboardApi, ManagedAccount } from "../lib/dashboard-api";
import { humanize } from "../lib/format";
import { useLoad } from "../lib/use-load";
import { accountName, ModerationDialog } from "./moderation-dialog";
import { AuditTable } from "./audit-table";
import { LoadState } from "./load-state";

const joinedDate = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "UTC",
});

export function AccountsView({
  api,
  profile,
}: {
  api: DashboardApi;
  profile: Profile;
}) {
  const isAdmin = profile.role === "ADMIN";
  const [selected, setSelected] = useState<ManagedAccount>();
  const [notice, setNotice] = useState("");
  const [changes, setChanges] = useState(0);
  const accounts = useLoad(
    useCallback((signal: AbortSignal) => api.accounts(signal), [api]),
  );

  function recordChange(message: string) {
    setNotice(message);
    setChanges((value) => value + 1);
    accounts.reload();
  }

  return (
    <>
      {notice && (
        <p className="status-note" role="status">
          {notice}
        </p>
      )}
      {isAdmin && <InviteStaff api={api} onInvited={recordChange} />}
      <section className="dashboard-section" aria-labelledby="accounts-heading">
        <h2 id="accounts-heading">Accounts</h2>
        <LoadState state={accounts} label="accounts">
          {(data) =>
            data.length === 0 ? (
              <p className="empty-card">No accounts yet.</p>
            ) : (
              <AccountTable
                accounts={data}
                profile={profile}
                onSelect={setSelected}
              />
            )
          }
        </LoadState>
      </section>
      <AuditSection
        key={"moderation" + changes}
        title="Moderation review"
        empty="No recommendations or status changes yet."
        load={api.moderation}
      />
      {isAdmin && (
        <AuditSection
          key={"audit" + changes}
          title="Audit history"
          empty="No audit events yet."
          load={api.audit}
        />
      )}
      <Dialog
        open={!!selected}
        onOpenChange={(open) => {
          if (!open) setSelected(undefined);
        }}
      >
        {selected && (
          <ModerationDialog
            api={api}
            account={selected}
            isAdmin={isAdmin}
            onDone={(message) => {
              setSelected(undefined);
              recordChange(message);
            }}
          />
        )}
      </Dialog>
    </>
  );
}

function AccountTable({
  accounts,
  profile,
  onSelect,
}: {
  accounts: ManagedAccount[];
  profile: Profile;
  onSelect: (account: ManagedAccount) => void;
}) {
  return (
    <div className="table-card">
      <Table label="Accounts">
        <thead>
          <TableRow>
            <TableHead>Account</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Created</TableHead>
            <TableHead>Action</TableHead>
          </TableRow>
        </thead>
        <tbody>
          {accounts.map((account) => (
            <TableRow key={account.id}>
              <TableCell>
                {accountName(account)}
                {account.displayName && account.email && (
                  <small>{account.email}</small>
                )}
              </TableCell>
              <TableCell>{humanize(account.role)}</TableCell>
              <TableCell>
                <Badge
                  variant={account.status === "ACTIVE" ? "accent" : "warning"}
                >
                  {humanize(account.status)}
                </Badge>
              </TableCell>
              <TableCell className="whitespace-nowrap">
                {joinedDate.format(new Date(account.createdAt))}
              </TableCell>
              <TableCell>
                {account.id === profile.id ? (
                  <span className="muted">Your account</span>
                ) : account.role === "ADMIN" ? (
                  <span className="muted">Protected</span>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={
                      actionLabel(account, profile) +
                      ": " +
                      accountName(account)
                    }
                    onClick={() => onSelect(account)}
                  >
                    {actionLabel(account, profile)}
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
        </tbody>
      </Table>
    </div>
  );
}

function actionLabel(account: ManagedAccount, profile: Profile) {
  const suspend = account.status === "ACTIVE";
  if (profile.role === "ADMIN") return suspend ? "Suspend" : "Restore";
  return suspend ? "Recommend suspension" : "Recommend restoring";
}

function InviteStaff({
  api,
  onInvited,
}: {
  api: DashboardApi;
  onInvited: (message: string) => void;
}) {
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const address = email.trim();
    setSending(true);
    setError("");
    try {
      await api.inviteStaff(address);
      setEmail("");
      onInvited("Invitation sent to " + address + ".");
    } catch (failure) {
      setError(readableError(failure));
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="dashboard-section" aria-labelledby="invite-heading">
      <h2 id="invite-heading">Invite staff</h2>
      <form className="invite-form" onSubmit={(event) => void invite(event)}>
        <label>
          Email
          <input
            type="email"
            required
            autoComplete="off"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <Button type="submit" disabled={sending}>
          {sending ? "Sending…" : "Send invitation"}
        </Button>
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
      </form>
    </section>
  );
}

function AuditSection({
  title,
  empty,
  load,
}: {
  title: string;
  empty: string;
  load: DashboardApi["audit"];
}) {
  const entries = useLoad(load);
  return (
    <section className="dashboard-section" aria-label={title}>
      <h2>{title}</h2>
      <LoadState state={entries} label={title.toLowerCase()}>
        {(data) =>
          data.length === 0 ? (
            <p className="empty-card">{empty}</p>
          ) : (
            <AuditTable label={title} entries={data} />
          )
        }
      </LoadState>
    </section>
  );
}

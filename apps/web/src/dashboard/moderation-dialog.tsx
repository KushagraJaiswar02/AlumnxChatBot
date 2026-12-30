import { useState, type FormEvent } from "react";
import { Button } from "../components/ui/button";
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../components/ui/dialog";
import { readableError } from "../lib/chat-api";
import type { DashboardApi, ManagedAccount } from "../lib/dashboard-api";

export function accountName(account: ManagedAccount) {
  return account.displayName ?? account.email ?? "Unnamed account";
}

function dialogCopy(name: string, suspend: boolean, isAdmin: boolean) {
  if (!isAdmin)
    return {
      title: suspend ? "Recommend suspension" : "Recommend restoring",
      description: `An administrator will review your recommendation for ${name}. The account does not change until then.`,
      confirm: "Send recommendation",
      done: `Your recommendation for ${name} was recorded.`,
    };
  return suspend
    ? {
        title: "Suspend this account?",
        description: `${name} will lose access until an administrator restores the account.`,
        confirm: "Suspend account",
        done: `${name} was suspended.`,
      }
    : {
        title: "Restore this account?",
        description: `${name} will be able to use the workspace again.`,
        confirm: "Restore account",
        done: `${name} was restored.`,
      };
}

export function ModerationDialog({
  api,
  account,
  isAdmin,
  onDone,
}: {
  api: DashboardApi;
  account: ManagedAccount;
  isAdmin: boolean;
  onDone: (message: string) => void;
}) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const suspend = account.status === "ACTIVE";
  const copy = dialogCopy(accountName(account), suspend, isAdmin);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !reason.trim()) return;
    setSaving(true);
    setError("");
    try {
      if (isAdmin)
        await api.changeStatus(
          account.id,
          suspend ? "SUSPENDED" : "ACTIVE",
          reason,
        );
      else
        await api.recommend(
          account.id,
          suspend ? "SUSPEND" : "RESTORE",
          reason,
        );
      onDone(copy.done);
    } catch (failure) {
      setError(readableError(failure));
      setSaving(false);
    }
  }

  return (
    <DialogContent>
      <DialogTitle>{copy.title}</DialogTitle>
      <DialogDescription>{copy.description}</DialogDescription>
      <form className="reason-form" onSubmit={(event) => void submit(event)}>
        <label>
          Reason (required)
          <textarea
            required
            rows={4}
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button
            type="submit"
            variant={isAdmin && suspend ? "destructive" : "default"}
            disabled={saving || !reason.trim()}
          >
            {saving ? "Saving…" : copy.confirm}
          </Button>
        </div>
      </form>
    </DialogContent>
  );
}

import { useState } from "react";
import { Button } from "./components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "./components/ui/dialog";
import { readableError } from "./lib/chat-api";

export interface Confirmation {
  title: string;
  description: string;
  action: string;
  run: () => Promise<void>;
}

export function ConfirmDialog({
  confirmation,
  onClose,
}: {
  confirmation: Confirmation | undefined;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={!!confirmation}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {confirmation && (
        <ConfirmContent confirmation={confirmation} onClose={onClose} />
      )}
    </Dialog>
  );
}

function ConfirmContent({
  confirmation,
  onClose,
}: {
  confirmation: Confirmation;
  onClose: () => void;
}) {
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");

  async function confirm() {
    setWorking(true);
    setError("");
    try {
      await confirmation.run();
      onClose();
    } catch (failure) {
      setError(readableError(failure));
      setWorking(false);
    }
  }

  return (
    <DialogContent>
      <DialogTitle>{confirmation.title}</DialogTitle>
      <DialogDescription>{confirmation.description}</DialogDescription>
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
          variant="destructive"
          disabled={working}
          onClick={() => void confirm()}
        >
          {working ? "Deleting…" : confirmation.action}
        </Button>
      </div>
    </DialogContent>
  );
}

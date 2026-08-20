"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { actionsForStatus } from "./statusOptions";

/**
 * Start / stop a campaign on Meta, with a confirmation step.
 *
 * ⚠️ EVERY ACTION HERE MOVES REAL MONEY, in one direction or the other, and
 * none of them is undoable by pressing the button again — a resumed campaign
 * has already spent, a paused one has already stopped collecting. So each one
 * confirms, and the modal says what happens in money terms rather than platform
 * terms.
 *
 * Rendered in two places (the plan brief's header and the top of the campaign's
 * Campaign view) off one source of truth for which actions exist, so the two
 * can't drift. Both pass a key from controlKeyFor, never from the status dot.
 */
export default function CampaignStatusActions({
  statusKey,
  status = "idle",
  error = null,
  onAction,
  size = "sm",
  align = "end",
}) {
  const [pending, setPending] = useState(null);
  const actions = actionsForStatus(statusKey);
  if (!actions.length || !onAction) return null;

  const busy = status === "busy";

  const run = async () => {
    const action = pending;
    setPending(null);
    if (action) await onAction(action.key);
  };

  return (
    <div className={`flex flex-col gap-1 ${align === "end" ? "items-end" : "items-start"}`}>
      <div className="flex items-center gap-2">
        {actions.map((a) => (
          <Button
            key={a.key}
            size={size}
            variant={a.variant}
            disabled={busy}
            onClick={() => setPending(a)}
          >
            {busy ? a.busyLabel : a.label}
          </Button>
        ))}
      </div>
      {status === "error" && error && (
        <p className={`max-w-[260px] text-[11px] leading-snug text-red-600 ${align === "end" ? "text-right" : ""}`}>
          {error}
        </p>
      )}

      <Modal isOpen={!!pending} onClose={() => setPending(null)} title={pending?.title}>
        <p className="text-[13px] leading-relaxed text-slate">{pending?.body}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={() => setPending(null)}>Cancel</Button>
          <Button size="sm" onClick={run}>{pending?.confirm}</Button>
        </div>
      </Modal>
    </div>
  );
}

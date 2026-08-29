"use client";

import { useState } from "react";
import { Modal, Button } from "@/components/ui";

/**
 * The confirm step on a manual settings change.
 *
 * ⚠️ EVERY EDIT HERE IS A LIVE CHANGE TO A REAL AD ACCOUNT, AND THE FORM DOES NOT LOOK
 * LIKE ONE. A settings page invites the muscle memory of a settings page — type, tab away,
 * assume it saved locally — and this one spends money the moment it writes. Blot's own
 * moves already get an approval card because Blot decided them; the owner's own edit does
 * not need persuading, but it does need a beat between typing and Meta.
 *
 * So this states the change in the owner's terms (from → to), names the consequence when
 * there is one worth naming, and takes a deliberate second click. It is not a nag: no
 * warning icon, no "are you sure", just the change and a button that says what it does.
 */
export default function ConfirmSetupEdit({ open, onClose, onConfirm, title, from, to, consequence, busy, error }) {
  const [confirming, setConfirming] = useState(false);

  async function handle() {
    setConfirming(true);
    try {
      await onConfirm();
    } finally {
      setConfirming(false);
    }
  }

  const working = busy || confirming;

  return (
    <Modal isOpen={open} onClose={working ? () => {} : onClose} maxWidth="max-w-sm">
      <p className="text-[15px] font-semibold text-ink">{title}</p>

      {(from || to) && (
        <div className="mt-3 flex items-center gap-2 text-[13px]">
          <span className="rounded-md bg-slate/8 px-2 py-1 text-ink/60 line-through">{from || "Not set"}</span>
          <span className="text-slate">to</span>
          <span className="rounded-md bg-plum/10 px-2 py-1 font-medium text-ink">{to}</span>
        </div>
      )}

      {consequence && <p className="mt-3 text-[12px] leading-relaxed text-ink/60">{consequence}</p>}

      <p className="mt-3 text-[12px] leading-relaxed text-slate">
        This changes your live campaign on Meta right away.
      </p>

      {error && <p className="mt-2 text-[11px] text-apricot">{error}</p>}

      <div className="mt-5 flex items-center justify-end gap-2">
        <Button variant="ghost" onClick={onClose} disabled={working}>Cancel</Button>
        <Button onClick={handle} disabled={working}>{working ? "Saving…" : "Save to Meta"}</Button>
      </div>
    </Modal>
  );
}

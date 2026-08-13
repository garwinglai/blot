"use client";

import { useState } from "react";
import { Modal, Button, TextArea } from "@/components/ui";
import { CREDITS_PER_USD } from "@/lib/billing/creditConfig";
import { previewAdjustment, readSignedInput } from "@/lib/billing/creditAdjustment";
import AmountField from "./AmountField";

const usd = (credits) => `$${(Math.abs(credits) / CREDITS_PER_USD).toFixed(2)}`;

/**
 * Add credits to an account by hand, or take them back off it.
 *
 * Both directions hit the PURCHASED pool. Removing is capped at what the user
 * actually has — the server clamps too, but the cap is previewed here so a
 * too-large removal is visible before it is confirmed rather than silently
 * turning into "all of it".
 */
export default function GrantCreditsModal({ user, onClose, onGranted }) {
  const [mode, setMode] = useState("add");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  function changeAmount(next) {
    const read = readSignedInput(next, mode);
    setMode(read.mode);
    setAmount(read.amount);
  }

  const removing = mode === "remove";
  // One source for what the admin is shown AND what gets sent — see the header
  // of creditAdjustment.js for why those must not be computed separately.
  const { applied, signed, newTotal, valid, clamped, empty } = previewAdjustment({
    amount,
    mode,
    purchased: user.purchased,
  });

  async function submit() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/credits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // `signed` is the previewed figure, already clamped — so what is sent is
        // by construction the number the admin just read on screen.
        body: JSON.stringify({ userId: user.userId, credits: signed, note }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "That didn't go through.");
        return;
      }
      onGranted();
    } catch {
      setError("That didn't go through.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal isOpen onClose={onClose} title={removing ? "Remove credits" : "Add credits"} showCloseButton>
      <p className="text-sm text-slate mb-4">
        {user.email} has {user.purchased.toLocaleString()} purchased credits.
      </p>

      <AmountField
        mode={mode}
        onModeChange={(m) => {
          setMode(m);
          setAmount("");
          setError(null);
        }}
        amount={amount}
        onAmountChange={changeAmount}
        purchased={user.purchased}
      />

      <p className="mt-1 mb-3 text-xs text-slate">
        {valid
          ? `${removing ? "Removes" : "Adds"} ${applied.toLocaleString()} credits (${usd(applied)} of AI usage). New purchased balance: ${newTotal.toLocaleString()}.`
          : removing
            ? "How many purchased credits to take back."
            : "How many purchased credits to add. They never expire."}
      </p>

      {clamped && (
        <p className="mb-3 text-xs text-apricot">
          They only have {user.purchased.toLocaleString()}, so this removes all of it.
          Credits already spent can't be taken back.
        </p>
      )}

      {empty && (
        <p className="mb-3 text-xs text-apricot">
          They have no purchased credits to remove. Plan credits aren't touched here.
        </p>
      )}

      <TextArea
        label="Why"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder={removing ? "Comp added to the wrong account" : "Demo account for the Acme call"}
        rows={2}
      />

      {!removing && user.heldBack && (
        <p className="mt-3 text-xs text-apricot">
          This user turned auto-spend off, so purchased credits are held back. They
          will not be able to spend these until they turn it back on.
        </p>
      )}

      {error && <p className="mt-3 text-sm text-apricot">{error}</p>}

      <div className="flex justify-end gap-2 mt-5">
        <Button variant="ghost" size="sm" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button size="sm" onClick={submit} disabled={!valid} loading={saving}>
          {removing ? "Remove credits" : "Add credits"}
        </Button>
      </div>
    </Modal>
  );
}

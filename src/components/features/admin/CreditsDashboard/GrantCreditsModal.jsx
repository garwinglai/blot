"use client";

import { useState } from "react";
import { Modal, Button, Input, TextArea } from "@/components/ui";
import { CREDITS_PER_USD } from "@/lib/billing/creditConfig";

// Roughly: a taste, a month of Light, a month of Pro.
const PRESETS = [5000, 13000, 36000];

const usd = (credits) => `$${(Math.abs(credits) / CREDITS_PER_USD).toFixed(2)}`;

export default function GrantCreditsModal({ user, onClose, onGranted }) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const parsed = Number(amount.trim());
  const valid = amount.trim() !== "" && Number.isInteger(parsed) && parsed !== 0;
  const newTotal = valid ? Math.max(user.purchased + parsed, 0) : user.purchased;

  async function submit() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/credits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.userId, credits: parsed, note }),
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
    <Modal isOpen onClose={onClose} title="Add credits" showCloseButton>
      <p className="text-sm text-slate mb-4">
        {user.email} has {user.purchased.toLocaleString()} purchased credits.
      </p>

      <div className="flex gap-2 mb-3">
        {PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setAmount(String(p))}
            className={`px-3 py-1.5 text-xs rounded-md border transition-colors ${
              amount.trim() === String(p)
                ? "border-plum text-plum bg-plum/10"
                : "border-slate/30 text-slate hover:text-ink"
            }`}
          >
            {p.toLocaleString()}
          </button>
        ))}
      </div>

      <Input
        label="Credits"
        type="number"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        placeholder="5000"
        autoFocus
      />
      <p className="mt-1 mb-3 text-xs text-slate">
        {valid
          ? `${parsed > 0 ? "Adds" : "Removes"} ${Math.abs(parsed).toLocaleString()} credits (${usd(parsed)} of AI usage). New purchased balance: ${newTotal.toLocaleString()}.`
          : "Use a negative number to correct a mistake."}
      </p>

      <TextArea
        label="Why"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Demo account for the Acme call"
        rows={2}
      />

      {user.heldBack && (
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
          {valid && parsed < 0 ? "Remove credits" : "Add credits"}
        </Button>
      </div>
    </Modal>
  );
}

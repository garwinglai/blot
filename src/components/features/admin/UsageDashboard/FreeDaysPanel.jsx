"use client";

import { useState } from "react";
import { Button, Input } from "@/components/ui";
import { trialDaysLeft } from "@/lib/billing/trial";

const PRESETS = [3, 7, 14];

/**
 * Comp this account extra free-trial days, or take comped days back.
 *
 * ⚠️ THIS DOES NOT MOVE THE TRIAL START DATE. It writes `trial_extra_days`, which
 * is a separate column precisely so the start date stays the durable record of
 * when this person first showed up. See the migration for the full reasoning.
 */
export default function FreeDaysPanel({ user, onClose, onDone }) {
  const [days, setDays] = useState("");
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const { trial } = user;
  const delta = Math.trunc(Number(days));
  const valid = Number.isFinite(delta) && delta !== 0 && days.trim() !== "";

  // The same function the gate calls, so the preview cannot promise a window the
  // server won't honour.
  const after = valid
    ? trialDaysLeft(trial.startedAt, Date.now(), trial.extraDays + delta)
    : null;

  // A subscriber is outside the trial system entirely — comping them does nothing.
  const pointless = !trial.onTrial && !trial.expired;

  async function submit() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/trial", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.userId, days: delta }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "That didn't go through.");
        return;
      }
      onDone();
    } catch {
      setError("That didn't go through.");
    } finally {
      setSaving(false);
    }
  }

  if (pointless) {
    return (
      <>
        <p className="text-sm text-slate mb-5">
          This account has subscribed, so it isn&apos;t on a trial and free days
          would do nothing. Adjust their credits instead.
        </p>
        <div className="flex justify-end mt-5">
          <Button variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </>
    );
  }

  return (
    <>
      <p className="text-sm text-slate mb-4">
        {trial.expired
          ? `Trial is over. Started on a ${trial.trialDays}-day window.`
          : `${trial.daysLeft} ${trial.daysLeft === 1 ? "day" : "days"} left of ${trial.trialDays}.`}
        {trial.extraDays > 0 && ` Already comped ${trial.extraDays}.`}
      </p>

      <div className="flex gap-2 mb-3">
        {PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setDays(String(p))}
            className={`px-3 py-1.5 text-xs rounded-md border transition-colors ${
              days.trim() === String(p)
                ? "border-plum text-plum bg-plum/10"
                : "border-slate/30 text-slate hover:text-ink"
            }`}
          >
            +{p} days
          </button>
        ))}
      </div>

      <Input
        label="Days"
        type="number"
        value={days}
        onChange={(e) => setDays(e.target.value)}
        placeholder="7"
        autoFocus
      />

      <p className="mt-1 mb-3 text-xs text-slate">
        {valid
          ? `${delta > 0 ? "Adds" : "Removes"} ${Math.abs(delta)} ${Math.abs(delta) === 1 ? "day" : "days"}. Trial then has ${after} ${after === 1 ? "day" : "days"} left.`
          : "How many days to add. A negative number takes comped days back."}
      </p>

      {valid && trial.expired && after === 0 && (
        <p className="mb-3 text-xs text-apricot">
          Not enough to reopen it — this trial ended more than {Math.abs(delta)} days
          ago. Add more days to bring them back.
        </p>
      )}

      {error && <p className="mt-3 text-sm text-apricot">{error}</p>}

      <div className="flex justify-end gap-2 mt-5">
        <Button variant="ghost" size="sm" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button size="sm" onClick={submit} disabled={!valid} loading={saving}>
          {delta < 0 ? "Remove days" : "Add days"}
        </Button>
      </div>
    </>
  );
}

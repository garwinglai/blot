"use client";

import { useEffect, useState } from "react";
import PlanFieldModal from "../PlanFieldModal";

// Daily-budget editor. Persists daily_budget_cents and (when duration is
// known) the lifetime mirror budget_cents = daily × days. Schedule lives
// in its own modal so each edit stays single-axis.
export default function BudgetEditor({ isOpen, onClose, dailyCents, durationDays, onSave }) {
  const initial = dailyCents != null ? Math.round(dailyCents / 100).toString() : "";
  const [draft, setDraft] = useState(initial);
  useEffect(() => { if (isOpen) setDraft(initial); }, [isOpen, initial]);

  const n = Number(draft);
  const isValid = Number.isFinite(n) && n > 0;
  const nextCents = isValid ? Math.round(n * 100) : null;
  const changed = nextCents !== dailyCents;
  const totalDollars = isValid && durationDays ? Math.round((n * durationDays)) : null;

  const handleSave = () => {
    const payload = { daily_budget_cents: nextCents };
    if (durationDays) payload.budget_cents = nextCents * durationDays;
    return onSave(payload);
  };

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Budget"
      description="How much Meta is allowed to spend per day on this campaign."
      onSave={handleSave}
      canSave={isValid && changed}
    >
      <label className="block">
        <span className="block text-[12px] text-slate mb-1.5">Daily budget</span>
        <div className="flex items-center border border-slate/25 rounded-md bg-paper focus-within:border-plum focus-within:ring-1 focus-within:ring-plum/30 px-3 py-2">
          <span className="text-[14px] text-slate mr-1">$</span>
          <input
            type="number"
            inputMode="numeric"
            value={draft}
            onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ""))}
            placeholder="100"
            autoFocus
            className="flex-1 min-w-0 text-[14px] text-ink bg-transparent outline-none tabular-nums"
          />
          <span className="text-[12px] text-slate ml-1">per day</span>
        </div>
      </label>
      {totalDollars != null && (
        <p className="text-[12px] text-slate">
          ${totalDollars.toLocaleString()} total over {durationDays} days at this pace.
        </p>
      )}
    </PlanFieldModal>
  );
}

export function formatBudget(dailyCents, durationDays) {
  if (dailyCents == null) return "$—/day";
  const daily = Math.round(dailyCents / 100);
  const total = durationDays ? `$${(daily * durationDays).toLocaleString()} total` : null;
  return total ? `$${daily.toLocaleString()}/day · ${total}` : `$${daily.toLocaleString()}/day`;
}

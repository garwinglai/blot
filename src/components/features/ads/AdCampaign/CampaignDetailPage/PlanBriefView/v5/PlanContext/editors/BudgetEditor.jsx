"use client";

import { useEffect, useState } from "react";
import PlanFieldModal from "../PlanFieldModal";

// Budget editor — cadence (daily vs lifetime) + amount. Daily spends a set
// amount each day and runs until paused; lifetime spends one total across the
// run and REQUIRES an end date (Meta rejects a lifetime budget without a stop
// time — see push.js:365). Switching cadence converts the amount using the
// scheduled duration so the spend pace carries over.
const CADENCES = [
  { key: "daily", label: "Daily", hint: "Per day, until paused" },
  { key: "lifetime", label: "Lifetime", hint: "One total for the run" },
];
const isLifetimePeriod = (p) => p === "lifetime" || p === "total";

export default function BudgetEditor({ isOpen, onClose, period, dailyCents, lifetimeCents, durationDays, onSave }) {
  const initialCadence = isLifetimePeriod(period) ? "lifetime" : "daily";
  const dailyDollars = dailyCents != null ? Math.round(dailyCents / 100) : null;
  const lifetimeDollars = lifetimeCents != null ? Math.round(lifetimeCents / 100) : null;

  const [cadence, setCadence] = useState(initialCadence);
  const [draft, setDraft] = useState("");
  useEffect(() => {
    if (!isOpen) return;
    setCadence(initialCadence);
    const seed = initialCadence === "lifetime" ? lifetimeDollars : dailyDollars;
    setDraft(seed != null ? String(seed) : "");
  }, [isOpen, initialCadence, dailyDollars, lifetimeDollars]);

  const switchCadence = (next) => {
    if (next === cadence) return;
    // Carry the spend pace over when a duration is known (daily × days ↔ total ÷ days).
    const n = Number(draft);
    if (Number.isFinite(n) && n > 0 && durationDays) {
      const converted = next === "lifetime" ? n * durationDays : Math.round(n / durationDays);
      setDraft(converted > 0 ? String(converted) : "");
    }
    setCadence(next);
  };

  const n = Number(draft);
  const amountValid = Number.isFinite(n) && n > 0;
  const cents = amountValid ? Math.round(n * 100) : null;
  const needsDuration = cadence === "lifetime" && !durationDays;
  const isValid = amountValid && !needsDuration;
  const changed =
    cadence !== initialCadence ||
    (cadence === "daily" ? cents !== dailyCents : cents !== lifetimeCents);

  const totalDaily = cadence === "daily" && durationDays && amountValid ? n * durationDays : null;
  const perDay = cadence === "lifetime" && durationDays && amountValid ? Math.round(n / durationDays) : null;

  const handleSave = () => {
    if (cadence === "lifetime") {
      return onSave({
        budget_period: "lifetime",
        lifetime_budget_cents: cents,
        budget_cents: cents,
        daily_budget_cents: durationDays ? Math.round(cents / durationDays) : cents,
      });
    }
    return onSave({
      budget_period: "daily",
      daily_budget_cents: cents,
      lifetime_budget_cents: null,
      ...(durationDays ? { budget_cents: cents * durationDays } : {}),
    });
  };

  const isLifetime = cadence === "lifetime";

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Budget"
      description="How much Meta is allowed to spend. Daily runs a set amount each day until you pause; lifetime spreads one total across the run."
      onSave={handleSave}
      canSave={isValid && changed}
    >
      <div className="grid grid-cols-2 gap-2">
        {CADENCES.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => switchCadence(c.key)}
            className={`text-left rounded-md border px-3 py-2 transition-colors ${cadence === c.key ? "border-plum bg-plum/5" : "border-slate/25 hover:border-slate/40"}`}
          >
            <div className="text-[13px] text-ink font-medium">{c.label}</div>
            <div className="text-[11px] text-slate">{c.hint}</div>
          </button>
        ))}
      </div>

      <label className="block">
        <span className="block text-[12px] text-slate mb-1.5">{isLifetime ? "Total budget" : "Daily budget"}</span>
        <div className="flex items-center border border-slate/25 rounded-md bg-paper focus-within:border-plum focus-within:ring-1 focus-within:ring-plum/30 px-3 py-2">
          <span className="text-[14px] text-slate mr-1">$</span>
          <input
            type="number"
            inputMode="numeric"
            value={draft}
            onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ""))}
            placeholder={isLifetime ? "1500" : "100"}
            autoFocus
            className="flex-1 min-w-0 text-[14px] text-ink bg-transparent outline-none tabular-nums"
          />
          <span className="text-[12px] text-slate ml-1">{isLifetime ? "total" : "per day"}</span>
        </div>
      </label>

      {needsDuration && (
        <p className="text-[12px] text-apricot bg-apricot/10 border border-apricot/30 rounded-md px-3 py-2">
          A lifetime budget needs an end date. Set a duration in Schedule first, then Meta paces the total across the run.
        </p>
      )}
      {totalDaily != null && (
        <p className="text-[12px] text-slate">${totalDaily.toLocaleString()} total over {durationDays} days at this pace.</p>
      )}
      {perDay != null && (
        <p className="text-[12px] text-slate">About ${perDay.toLocaleString()}/day over {durationDays} days.</p>
      )}
      {/* Cross-level effect: the budget cadence gates ad scheduling on the ad
          sets. Flag it at the moment of change so the ripple isn't a surprise. */}
      {cadence !== initialCadence && cadence === "lifetime" && !needsDuration && (
        <p className="text-[12px] text-slate bg-plum/5 border border-plum/20 rounded-md px-3 py-2">
          Unlocks ad scheduling — you can run each ad set on specific days and hours from the Ad sets step.
        </p>
      )}
      {cadence !== initialCadence && cadence === "daily" && (
        <p className="text-[12px] text-slate bg-plum/5 border border-plum/20 rounded-md px-3 py-2">
          Ad sets will run all the time. Any specific-hour scheduling turns off — that needs a lifetime budget.
        </p>
      )}
    </PlanFieldModal>
  );
}

export function formatBudget(dailyCents) {
  if (dailyCents == null) return "$—/day";
  const daily = Math.round(dailyCents / 100);
  return `$${daily.toLocaleString()}/day`;
}

// Budget summary that respects cadence — lifetime shows the total, daily the
// per-day amount. Used by the campaign Budget row.
export function formatBudgetSummary({ period, dailyCents, lifetimeCents }) {
  if (isLifetimePeriod(period)) {
    if (lifetimeCents == null) return "$— total";
    return `$${Math.round(lifetimeCents / 100).toLocaleString()} total`;
  }
  return formatBudget(dailyCents);
}

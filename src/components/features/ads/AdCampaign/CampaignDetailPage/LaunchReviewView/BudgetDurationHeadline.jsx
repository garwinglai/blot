"use client";

import { formatBudgetDisplay, toDailyCents } from "@/lib/utils/budget";

export default function BudgetDurationHeadline({ planData }) {
  if (!planData) return null;
  const durationDays = planData.schedule?.duration_days || 14;
  const period = planData.budget_period || "daily";
  const budgetCents = planData.budget_cents || planData.daily_budget_cents || 0;
  const dailyCents = toDailyCents(budgetCents, period, durationDays);
  const totalCents = dailyCents * durationDays;

  const primary = formatBudgetDisplay(budgetCents, period);
  const durationLabel = `${durationDays} day${durationDays === 1 ? "" : "s"}`;
  const totalLabel = `$${Math.round(totalCents / 100).toLocaleString()} total`;

  return (
    <div>
      <p className="text-[24px] font-semibold text-ink leading-tight">
        {primary} <span className="text-slate/70 font-normal">for {durationLabel}</span>
      </p>
      <p className="mt-1 text-[13px] text-slate">{totalLabel}</p>
    </div>
  );
}

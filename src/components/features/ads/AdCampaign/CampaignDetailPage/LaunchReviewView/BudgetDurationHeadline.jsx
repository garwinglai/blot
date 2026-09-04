"use client";

import { formatBudgetDisplay, toDailyCents } from "@/lib/utils/budget";
import { useMoney } from "@/contexts/CurrencyContext";

// Pre-launch summary block: paused-draft note up top so the user knows
// nothing spends yet, then three plain text rows for the facts they're
// about to commit (budget, duration, structure). No headline, no chrome —
// just labeled text so the eye scans straight down the column.
export default function BudgetDurationHeadline({
  planData,
  campaignsCount,
  adSetsCount,
  adsCount,
}) {
  // ⚠️ ABOVE THE EARLY RETURN. Hooks cannot be called conditionally, and the
  // `!planData` bail below would otherwise skip this on some renders and not
  // others — the classic "rendered more hooks than during the previous render".
  const { currency } = useMoney();
  if (!planData) return null;

  const durationDays = planData.schedule?.duration_days || 14;
  const period = planData.budget_period || "daily";
  const budgetCents = planData.budget_cents || planData.daily_budget_cents || 0;
  const dailyCents = toDailyCents(budgetCents, period, durationDays);

  const budgetLabel = formatBudgetDisplay(dailyCents, "daily", currency);
  const durationLabel = `${durationDays} day${durationDays === 1 ? "" : "s"}`;
  const structureLabel =
    `${campaignsCount} campaign${campaignsCount === 1 ? "" : "s"}, ` +
    `${adSetsCount} ad set${adSetsCount === 1 ? "" : "s"}, ` +
    `${adsCount} ad${adsCount === 1 ? "" : "s"}`;

  return (
    <div className="space-y-4">
      <p className="text-[13px] text-slate leading-relaxed">
        <span className="text-ink">This plan goes to Meta as a paused draft.</span>{" "}
        Nothing spends money yet. You review everything in Meta Ads Manager and turn it on when you're ready.
      </p>
      <div className="text-[13px] text-ink space-y-1">
        <p><span className="text-slate">Budget:</span> {budgetLabel}</p>
        <p><span className="text-slate">Duration:</span> {durationLabel}</p>
        <p><span className="text-slate">Structure:</span> {structureLabel}</p>
      </div>
    </div>
  );
}

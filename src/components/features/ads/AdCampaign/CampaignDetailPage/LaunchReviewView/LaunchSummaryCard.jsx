"use client";

import { formatBudgetDisplay, planDailyCents } from "@/lib/utils/budget";
import { useMoney } from "@/contexts/CurrencyContext";
import SettingsCard from "../shared/SettingsCard";
import PlanContextRow from "../PlanBriefView/v5/PlanContext/PlanContextRow";

/**
 * What this launch actually creates, in the card language Plan and Setup use.
 *
 * The campaign's name is already in the page header, so the card is titled by
 * what it is instead. Three facts, one per row — the same label column the rest
 * of the builder runs down.
 */
export default function LaunchSummaryCard({ planData, campaignsCount, adSetsCount, adsCount }) {
  // ⚠️ ABOVE THE EARLY RETURN. Hooks cannot be called conditionally, and the
  // `!planData` bail below would otherwise skip this on some renders and not
  // others — the classic "rendered more hooks than during the previous render".
  const { currency } = useMoney();
  if (!planData) return null;

  const durationDays = planData.schedule?.duration_days || 14;
  // ⚠️ planDailyCents, never budget_cents directly — it holds the RUN TOTAL on a
  // daily plan while budget_period still reads "daily". This page showed
  // "$1,500/day" for a $50/day plan, one click before launch.
  const dailyCents = planDailyCents(planData, { durationDays });

  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

  return (
    <section className="@container space-y-3">
      <p className="text-[13px] leading-relaxed text-slate">
        <span className="text-ink">Everything goes to Meta paused.</span> Nothing spends until you
        turn it on, here or in Ads Manager.
      </p>
      <SettingsCard title="What goes to Meta">
        <PlanContextRow label="Budget">
          {formatBudgetDisplay(dailyCents, "daily", currency)}
        </PlanContextRow>
        <PlanContextRow label="Duration">{plural(durationDays, "day")}</PlanContextRow>
        <PlanContextRow label="Structure">
          {[
            plural(campaignsCount, "campaign"),
            plural(adSetsCount, "ad set"),
            plural(adsCount, "ad"),
          ].join(" · ")}
        </PlanContextRow>
      </SettingsCard>
    </section>
  );
}

"use client";

import { useEffect, useState } from "react";
import {
  SettingsSection, SettingField, ReadOnlyValue, DrawerField,
} from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import { budgetSummary, daypartingSummary } from "@/lib/ads/plan/adSetSummaries";
import { formatSchedule } from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/editors/ScheduleEditor";

/**
 * Meta's "Budget & schedule". Under a campaign budget (Advantage campaign
 * budget, which is Blot's default) Meta owns the split, so the amount is shown
 * with the way back to the campaign rather than an input that would lie.
 *
 * The dates are the campaign's for the same reason: Blot runs one flight, and
 * two places to set an end date is how they end up disagreeing.
 */
export default function BudgetScheduleSection({
  adSet, planData, budgetLevel, isEditable, onSaveBudget, onEditDayparting, onGoToCampaign,
}) {
  const isLifetime = planData?.budget_period === "lifetime" || planData?.budget_period === "total";
  const planDailyCents = planData?.daily_budget_cents || (isLifetime ? 0 : planData?.budget_cents) || 0;
  const canEditBudget = budgetLevel === "adset" && !isLifetime && isEditable;
  const backToCampaign = onGoToCampaign ? (
    <button type="button" onClick={onGoToCampaign} className="shrink-0 text-[12px] text-plum">Edit on campaign</button>
  ) : null;

  return (
    <SettingsSection title="Budget &amp; schedule">
      <SettingField
        label="Budget"
        htmlFor={canEditBudget ? "adset-budget" : undefined}
        info={canEditBudget
          ? "This ad set's own daily amount. It holds this budget whether or not it is the one performing."
          : "The campaign holds one budget and Meta moves it to whichever ad set is working, so there is no per-ad-set amount to set. Turn off Advantage campaign budget on the campaign to split it by hand."}
      >
        {canEditBudget ? (
          <AdSetBudgetInput
            cents={adSet?.budget_cents > 0
              ? adSet.budget_cents
              : Math.round(planDailyCents * ((adSet?.budget_split_pct || 0) / 100))}
            onSave={onSaveBudget}
          />
        ) : (
          <ReadOnlyValue action={backToCampaign}>
            {budgetSummary(adSet, { budgetLevel, planDailyCents })}
          </ReadOnlyValue>
        )}
      </SettingField>

      <SettingField
        label="Schedule"
        info="Blot runs one flight across the whole campaign, so the dates are set once on the campaign rather than per ad set."
      >
        <ReadOnlyValue action={backToCampaign}>{formatSchedule(planData?.schedule)}</ReadOnlyValue>
      </SettingField>

      <SettingField
        label="Ad scheduling"
        info={isLifetime
          ? "Run this ad set only on chosen days and hours. Useful when your buyers are only around at certain times, and a waste of budget when they are not."
          : "Choosing specific hours requires a lifetime budget, because Meta needs a fixed total to pace across the chosen slots. This campaign runs on a daily budget."}
      >
        <DrawerField
          value={daypartingSummary(adSet)}
          disabled={!(isEditable && isLifetime)}
          onOpen={onEditDayparting}
        />
      </SettingField>
    </SettingsSection>
  );
}

/**
 * Dollars in, cents out, saved on blur or Enter. Nothing here reaches Meta
 * until launch, so a save button would be ceremony over a draft.
 */
function AdSetBudgetInput({ cents, onSave }) {
  const [text, setText] = useState(() => (cents > 0 ? (cents / 100).toFixed(2) : ""));
  useEffect(() => { setText(cents > 0 ? (cents / 100).toFixed(2) : ""); }, [cents]);

  const commit = () => {
    const next = Math.round(Number(text.replace(/[^0-9.]/g, "")) * 100);
    if (!Number.isFinite(next) || next <= 0 || next === cents) {
      setText(cents > 0 ? (cents / 100).toFixed(2) : "");
      return;
    }
    onSave(next);
  };

  return (
    <div className="flex items-center gap-2 rounded-lg border border-silver bg-card px-3 py-2 focus-within:border-plum focus-within:ring-2 focus-within:ring-plum/30">
      <span className="text-[13.5px] text-slate">$</span>
      <input
        id="adset-budget"
        inputMode="decimal"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink focus:outline-none"
      />
      <span className="text-[13.5px] text-slate">per day</span>
    </div>
  );
}

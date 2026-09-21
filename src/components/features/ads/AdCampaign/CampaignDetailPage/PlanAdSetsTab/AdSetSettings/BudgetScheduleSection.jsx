"use client";

import {
  SettingsSection, SettingField, ReadOnlyValue, DrawerField,
} from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import BidStrategyFields from "@/components/features/ads/AdCampaign/CampaignDetailPage/shared/BidStrategyFields";
import { budgetSummary, daypartingSummary, spendLimitsSummary } from "@/lib/ads/plan/adSetSummaries";
import { formatSchedule } from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/editors/ScheduleEditor";

/**
 * Meta's "Budget & schedule", which is two different sections depending on who
 * holds the money.
 *
 * ⚠️ UNDER A CAMPAIGN BUDGET THE AD SET HAS NO BUDGET — IT HAS LIMITS. Meta
 * replaces the amount with one "Ad set spending limits" row that opens to a
 * floor and a ceiling on what the campaign may hand this ad set in a day ("to
 * use this field, daily budget must be specified in the Campaign"). Under ad set
 * budgets the amount comes back, and it opens the panel rather than an input,
 * because one ad set's number only means something next to its siblings' — the
 * campaign spends their sum.
 *
 * The dates stay the campaign's either way: Blot runs one flight, and two
 * places to set an end date is how they end up disagreeing.
 */
export default function BudgetScheduleSection({
  adSet, planData, budgetLevel, bidStrategy, bidCapCents, isEditable,
  onEditBudgets, onEditSpendLimits, onSaveBidStrategy, onEditDayparting, onGoToCampaign,
}) {
  const isLifetime = planData?.budget_period === "lifetime" || planData?.budget_period === "total";
  const planDailyCents = planData?.daily_budget_cents || (isLifetime ? 0 : planData?.budget_cents) || 0;
  const isAbo = budgetLevel === "adset";
  // ⚠️ IT HAD NO HOVER AND NO POINTER, so the only thing saying it was clickable
  // was its colour — and Tailwind 4 drops the browser's default pointer cursor
  // on buttons, so even the cursor stayed an arrow over it. Brightening plum
  // and underlining on hover is what the rest of this page family does.
  const backToCampaign = onGoToCampaign ? (
    <button
      type="button"
      onClick={onGoToCampaign}
      className="shrink-0 cursor-pointer whitespace-nowrap text-[12px] text-plum transition hover:underline hover:brightness-125"
    >
      Edit on campaign
    </button>
  ) : null;

  return (
    <SettingsSection title="Budget &amp; schedule">
      <SettingField
        label="Budget"
        action={isAbo ? null : backToCampaign}
        info={isAbo
          ? "What this ad set spends per day. It keeps that amount whether or not it is the one working, and your campaign spends every ad set's amount added together."
          : "The campaign holds one budget and Meta gives more of it to whichever ad set is working. To set each amount yourself, change the budget level on the campaign."}
      >
        {isAbo ? (
          <DrawerField
            value={budgetSummary(adSet, { budgetLevel, planDailyCents, isLifetime })}
            disabled={!isEditable}
            onOpen={onEditBudgets}
          />
        ) : (
          <ReadOnlyValue>
            {budgetSummary(adSet, { budgetLevel, planDailyCents, isLifetime })}
          </ReadOnlyValue>
        )}
      </SettingField>

      {!isAbo && (
        <SettingField
          label="Ad set spending limits"
          info="The least and the most the campaign may give this ad set in a day. A minimum keeps a test running that Meta would otherwise stop funding, and a maximum stops one ad set taking most of the budget. Both optional."
        >
          <DrawerField
            value={spendLimitsSummary(adSet)}
            disabled={!isEditable}
            onOpen={onEditSpendLimits}
          />
        </SettingField>
      )}

      {isAbo && (
        <BidStrategyFields
          scope="adset"
          bidStrategy={bidStrategy}
          bidCapCents={bidCapCents}
          isEditable={isEditable}
          onSave={onSaveBidStrategy}
        />
      )}

      <SettingField
        label="Schedule"
        action={backToCampaign}
        info="Every ad set runs on the same dates, so they are set once on the campaign."
      >
        <ReadOnlyValue>{formatSchedule(planData?.schedule)}</ReadOnlyValue>
      </SettingField>

      <SettingField
        label="Ad scheduling"
        info={isLifetime
          ? "Run this ad set only on the days and hours you pick. Worth doing when your buyers are only around at certain times, like a lunch offer."
          : "Picking specific hours needs a lifetime budget, and this campaign runs on a daily one."}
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

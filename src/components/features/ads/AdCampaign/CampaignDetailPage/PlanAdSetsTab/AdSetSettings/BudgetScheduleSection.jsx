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
  const backToCampaign = onGoToCampaign ? (
    <button type="button" onClick={onGoToCampaign} className="shrink-0 text-[12px] text-plum">Edit on campaign</button>
  ) : null;

  return (
    <SettingsSection title="Budget &amp; schedule">
      <SettingField
        label="Budget"
        info={isAbo
          ? "This ad set's own amount. It holds it whether or not it is the one performing, and the campaign spends what every ad set adds up to — raising this one raises the total rather than taking it from another."
          : "The campaign holds one budget and Meta moves it to whichever ad set is working, so there is no per-ad-set amount to set. Switch the budget level on the campaign to split it by hand."}
      >
        {isAbo ? (
          <DrawerField
            value={budgetSummary(adSet, { budgetLevel, planDailyCents, isLifetime })}
            disabled={!isEditable}
            onOpen={onEditBudgets}
          />
        ) : (
          <ReadOnlyValue action={backToCampaign}>
            {budgetSummary(adSet, { budgetLevel, planDailyCents, isLifetime })}
          </ReadOnlyValue>
        )}
      </SettingField>

      {!isAbo && (
        <SettingField
          label="Ad set spending limits"
          info="A floor and a ceiling on what the campaign may spend here in a day: a minimum keeps a test alive that Meta would otherwise starve, a maximum stops one ad set eating the budget before the others have been read. Both optional."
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

"use client";

import {
  SettingsSection, SettingField, ReadOnlyValue, DrawerField,
} from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import BidStrategyFields from "@/components/features/ads/AdCampaign/CampaignDetailPage/shared/BidStrategyFields";
import { budgetSummary, daypartingSummary, spendLimitsSummary } from "@/lib/ads/plan/adSetSummaries";
import { formatSchedule, effectiveAdSetSchedule } from "@/lib/ads/plan/scheduleSummary";
import { budgetSchedulesSummary } from "@/lib/ads/plan/budgetSchedules";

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
 * ⚠️ THE DATES LIVE HERE, BECAUSE META KEEPS THEM HERE. They used to be the campaign's, on
 * the reasoning that Blot runs one flight and two places to set an end date is how they end
 * up disagreeing. That reasoning was sound and the field was in the wrong place anyway:
 * Meta's campaign start_time is read-only and derived from the ad sets, so a campaign-level
 * write was accepted and dropped. Putting it where Meta keeps it also buys the thing that
 * made Meta put it there — prospecting can start on day one and retargeting on day seven,
 * once there is a pixel pool worth retargeting. An ad set with no dates of its own still
 * runs the plan's, so a campaign with one flight still behaves like one.
 * See lib/ads/plan/scheduleSummary.
 */
export default function BudgetScheduleSection({
  adSet, planData, budgetLevel, bidStrategy, bidCapCents, isEditable, locks = null,
  needsSchedule = false,
  onEditBudgets, onEditSpendLimits, onSaveBidStrategy, onEditDayparting, onEditSchedule,
  onEditBudgetSchedules, onGoToCampaign,
}) {
  const lock = (key) => locks?.[key] || null;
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
        lock={lock("budget")}
        action={isAbo ? null : backToCampaign}
        info={isAbo
          ? "What this ad set spends per day. It keeps that amount whether or not it is the one working, and your campaign spends every ad set's amount added together."
          : "The campaign holds one budget and Meta gives more of it to whichever ad set is working. To set each amount yourself, change the budget level on the campaign."}
      >
        {isAbo ? (
          <DrawerField
            value={budgetSummary(adSet, { budgetLevel, planDailyCents, isLifetime })}
            disabled={!isEditable || !!lock("budget")}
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
          lock={lock("spend_limits")}
          info="The least and the most the campaign may give this ad set in a day. A minimum keeps a test running that Meta would otherwise stop funding, and a maximum stops one ad set taking most of the budget. Both optional."
        >
          <DrawerField
            value={spendLimitsSummary(adSet)}
            disabled={!isEditable || !!lock("spend_limits")}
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
          lock={lock("bid_strategy")}
          onSave={onSaveBidStrategy}
        />
      )}

      {isAbo && (
        <SettingField
          label="Budget scheduling"
          lock={lock("budget_schedules")}
          info="Spend more than usual over a window you pick — a sale weekend, a launch, Black Friday. Meta calls these high demand periods. Outside them this ad set goes back to its normal daily budget."
        >
          <DrawerField
            value={budgetSchedulesSummary(adSet?.budget_schedules)}
            disabled={!isEditable || !!lock("budget_schedules")}
            onOpen={onEditBudgetSchedules}
          />
        </SettingField>
      )}

      <SettingField
        label="Schedule"
        needed={needsSchedule}
        lock={lock("schedule")}
        info="When this ad set runs. Meta keeps the dates on the ad set rather than the campaign, so one can start later than another — retargeting once there are enough people to retarget, or a promo over a sale weekend. Nothing spends until you launch, so the start date can stay empty."
      >
        <DrawerField
          value={formatSchedule(effectiveAdSetSchedule(planData, adSet))}
          disabled={!isEditable || !!lock("schedule")}
          onOpen={onEditSchedule}
        />
      </SettingField>

      <SettingField
        label="Ad scheduling"
        lock={lock("dayparting")}
        info={isLifetime
          ? "Run this ad set only on the days and hours you pick. Worth doing when your buyers are only around at certain times, like a lunch offer."
          : "Picking specific hours needs a lifetime budget, and this campaign runs on a daily one."}
      >
        <DrawerField
          value={daypartingSummary(adSet)}
          disabled={!(isEditable && isLifetime) || !!lock("dayparting")}
          onOpen={onEditDayparting}
        />
      </SettingField>
    </SettingsSection>
  );
}

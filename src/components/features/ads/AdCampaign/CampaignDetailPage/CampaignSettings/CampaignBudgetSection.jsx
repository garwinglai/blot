"use client";

import {
  SettingsSection, SettingField, MoneyInput, SelectDrawer, DrawerField, InlineToggle,
  ReadOnlyValue, MoreOptionsSection,
} from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import BidStrategyFields from "@/components/features/ads/AdCampaign/CampaignDetailPage/shared/BidStrategyFields";
import { budgetSchedulesSummary } from "@/lib/ads/plan/budgetSchedules";

const CADENCES = [
  { value: "daily", label: "Daily budget", description: "A set amount each day, running until you pause it." },
  { value: "lifetime", label: "Lifetime budget", description: "One total, paced by Meta across the run. Needs an end date." },
];

const BUDGET_LEVELS = [
  {
    value: "campaign",
    label: "Campaign budget (CBO)",
    description: "One budget held at the campaign. Meta moves it to whichever ad set is working, hour by hour. Advantage campaign budget, in Meta's words.",
  },
  {
    value: "adset",
    label: "Ad set budgets (ABO)",
    description: "Each ad set holds its own budget and keeps it, whether or not it is the one performing. What you set is what each one spends, and the campaign spends the sum.",
  },
];

const money = (cents) => `$${Math.round((cents || 0) / 100).toLocaleString()}`;

/**
 * Meta's campaign budget step — and which of Meta's two budget models this
 * campaign runs on.
 *
 * ⚠️ THE MODEL DECIDES WHICH FIELDS EXIST, EXACTLY AS IT DOES IN ADS MANAGER.
 * Under ad set budgets Meta has no campaign amount and no campaign bid strategy:
 * both move to the ad sets. Leaving them on the page would mean editing numbers
 * that never reach Meta — the silent kind of wrong, where the form says one
 * thing and the launch does another. The campaign spending limit stays in both,
 * because Meta keeps it in both.
 *
 * ⚠️ THE CADENCE AND THE AMOUNT ARE ONE DECISION AND SAVE THROUGH ONE TRANSFORM.
 * Switching daily to lifetime carries the spend PACE across, so $100 a day over
 * 14 days becomes $1,400 total rather than $1,400 becoming $100.
 *
 * ⚠️ THE SCHEDULE READS HERE AND IS EDITED ON THE AD SET, BECAUSE THAT IS WHERE META KEEPS
 * IT. Meta's docs: "At the campaign level, start_time is a read only field. You can setup
 * start_time at the ad set level" — the campaign's dates are a merge of its ad sets'. This
 * row used to be a full editor, and on a LIVE campaign it wrote start_time/stop_time to the
 * campaign, which Meta accepts and drops. The drawer closed, the row showed new dates, and
 * nothing had changed on Meta. A rollup cannot lie that way. See lib/ads/plan/scheduleSummary.
 */
export default function CampaignBudgetSection({
  budgetLevel, adSetCount, adSetTotalCents, budgetSharing, period, dailyCents, lifetimeCents,
  durationDays, scheduleSummary, budgetSchedules, bidStrategy, bidCapCents, spendCapCents,
  needsBudget = false, isEditable, locks = null,
  onSaveBudgetLevel, onSaveBudget, onSaveCadence, onSaveBidStrategy, onSaveSpendCap,
  onSaveBudgetSharing, onEditAdSetBudgets, onEditBudgetSchedules,
}) {
  // A live campaign fixes the budget MODEL and the CADENCE at creation and leaves the amount
  // alone, which is why they are separate keys rather than one "budget" lock.
  const lock = (key) => locks?.[key] || null;
  const isLifetime = period === "lifetime" || period === "total";
  const isAbo = budgetLevel === "adset";
  const amountCents = isLifetime ? lifetimeCents : dailyCents;
  const sets = adSetCount === 1 ? "ad set" : `${adSetCount} ad sets`;

  return (
    <SettingsSection title="Campaign budget">
      <SettingField
        label="Budget level"
        lock={lock("budget_level")}
        info={`Who divides the money. Pick campaign and Meta splits it across your ${sets}, giving more to whichever is doing better. Pick ad sets and you set each amount yourself, and it stays where you put it.`}
      >
        <SelectDrawer
          title="Budget level"
          description="Meta's two budget models. The campaign version optimizes for the campaign's total result; the ad set version protects each test from being starved by a faster-spending neighbour."
          value={isAbo ? "adset" : "campaign"}
          options={BUDGET_LEVELS}
          disabled={!isEditable || !!lock("budget_level")}
          onChange={onSaveBudgetLevel}
        />
      </SettingField>

      {isAbo ? (
        <SettingField
          label="Ad set budgets"
          needed={needsBudget}
          lock={lock("ad_set_budgets")}
          info="You set an amount on each ad set, and the campaign spends all of them added together. Raising one raises your total daily spend rather than taking money from the others."
        >
          <DrawerField
            value={adSetTotalCents > 0
              ? `${money(adSetTotalCents)} ${isLifetime ? "total" : "a day"} across ${sets}`
              : "Not set"}
            disabled={!isEditable || !!lock("ad_set_budgets")}
            onOpen={onEditAdSetBudgets}
          />
        </SettingField>
      ) : (
        <>
          <SettingField
            label="Budget"
            lock={lock("budget_cadence")}
            info="Daily spends the same amount every day until you pause it. Lifetime is one total for the whole run that Meta spreads across your dates, so it needs an end date."
          >
            <SelectDrawer
              title="Budget type"
              description="How Meta is allowed to pace your spend. Switching carries the pace over, so a daily amount becomes the equivalent total rather than a cut."
              value={isLifetime ? "lifetime" : "daily"}
              options={CADENCES}
              disabled={!isEditable || !!lock("budget_cadence")}
              onChange={onSaveCadence}
            />
          </SettingField>

          <SettingField
            label={isLifetime ? "Total amount" : "Daily amount"}
            htmlFor="campaign-budget-amount"
            needed={needsBudget}
            lock={lock("budget_amount")}
            info={budgetInfo({ isLifetime, amountCents, durationDays })}
          >
            <MoneyInput
              id="campaign-budget-amount"
              cents={amountCents}
              disabled={!isEditable || !!lock("budget_amount")}
              suffix={isLifetime ? "total" : "per day"}
              placeholder={isLifetime ? "1500" : "100"}
              onSave={onSaveBudget}
            />
          </SettingField>
        </>
      )}

      <SettingField
        label="Schedule"
        info="When the campaign runs. Meta keeps the dates on each ad set and adds them up here, so this is what your ad sets come to — change them on the ad set itself."
      >
        <ReadOnlyValue>{scheduleSummary}</ReadOnlyValue>
      </SettingField>

      {/* Under ad set budgets there is no campaign amount to raise, so Meta hangs the
          periods off each ad set instead and BudgetScheduleSection shows them there. */}
      {!isAbo && (
        <SettingField
          label="Budget scheduling"
          lock={lock("budget_schedules")}
          info="Spend more than usual over a window you pick — a sale weekend, a launch, Black Friday. Meta calls these high demand periods. Outside them the campaign goes back to its normal daily budget."
        >
          <DrawerField
            value={budgetSchedulesSummary(budgetSchedules)}
            disabled={!isEditable || !!lock("budget_schedules")}
            onOpen={onEditBudgetSchedules}
          />
        </SettingField>
      )}

      {/* Meta takes the bid strategy on the ad sets under ABO — so it is edited
          there, on the object that carries it. */}
      {!isAbo && (
        <BidStrategyFields
          bidStrategy={bidStrategy}
          bidCapCents={bidCapCents}
          isEditable={isEditable}
          lock={lock("bid_strategy")}
          onSave={onSaveBidStrategy}
        />
      )}

      {isAbo && adSetCount > 1 && (
        <SettingField
          label="Ad set budget sharing"
          lock={lock("budget_sharing")}
          info="Lets an ad set give up to 20% of its daily budget to another one that is doing better. It also makes a fair comparison harder, because whichever starts well ends up with more money and more results behind it."
        >
          <InlineToggle
            id="campaign-budget-sharing"
            label={budgetSharing ? "On" : "Off"}
            checked={Boolean(budgetSharing)}
            disabled={!isEditable || !!lock("budget_sharing")}
            onChange={onSaveBudgetSharing}
          />
        </SettingField>
      )}

      {/* ⚠️ BEHIND THE DISCLOSURE BECAUSE ALMOST NOBODY SETS IT, NOT BECAUSE IT IS OBSCURE.
          A lifetime ceiling on a campaign already governed by a daily budget and a schedule
          is a belt over braces — real, occasionally the right call, and a row that made the
          budget section one decision longer for everyone who was never going to use it. It
          keeps its value in the summary line when it IS set, so nothing hides a live cap. */}
      <MoreOptionsSection
        compact
        label="More budget options"
        defaultOpen={Number(spendCapCents) > 0}
      >
        <SettingField
          label="Campaign spending limit"
          htmlFor="campaign-spend-cap"
          lock={lock("spend_cap")}
          info="The most this campaign can ever spend in total, however long it runs. Meta stops delivery when it is reached. Optional, and most campaigns leave it empty."
        >
          <MoneyInput
            id="campaign-spend-cap"
            cents={spendCapCents}
            allowEmpty
            disabled={!isEditable || !!lock("spend_cap")}
            placeholder="No limit"
            suffix="total"
            onSave={onSaveSpendCap}
          />
        </SettingField>
      </MoreOptionsSection>
    </SettingsSection>
  );
}

function budgetInfo({ isLifetime, amountCents, durationDays }) {
  const base = isLifetime
    ? "The most Meta can spend across the whole run."
    : "Spent every day until you pause the campaign.";
  if (!amountCents || !durationDays) return base;
  const dollars = Math.round(amountCents / 100);
  return isLifetime
    ? `${base} That is about $${Math.round(dollars / durationDays).toLocaleString()} a day over ${durationDays} days.`
    : `${base} That is $${(dollars * durationDays).toLocaleString()} over ${durationDays} days at this pace.`;
}

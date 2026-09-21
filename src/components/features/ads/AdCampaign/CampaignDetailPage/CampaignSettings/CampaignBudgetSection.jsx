"use client";

import {
  SettingsSection, SettingField, MoneyInput, SelectDrawer, DrawerField, InlineToggle,
} from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import BidStrategyFields from "@/components/features/ads/AdCampaign/CampaignDetailPage/shared/BidStrategyFields";
import { formatSchedule } from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/editors/ScheduleEditor";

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
 */
export default function CampaignBudgetSection({
  budgetLevel, adSetCount, adSetTotalCents, budgetSharing, period, dailyCents, lifetimeCents,
  durationDays, schedule, bidStrategy, bidCapCents, spendCapCents,
  needsBudget = false, needsSchedule = false, isEditable,
  onSaveBudgetLevel, onSaveBudget, onSaveCadence, onSaveBidStrategy, onSaveSpendCap,
  onSaveBudgetSharing, onEditSchedule, onEditAdSetBudgets,
}) {
  const isLifetime = period === "lifetime" || period === "total";
  const isAbo = budgetLevel === "adset";
  const amountCents = isLifetime ? lifetimeCents : dailyCents;
  const sets = adSetCount === 1 ? "ad set" : `${adSetCount} ad sets`;

  return (
    <SettingsSection title="Campaign budget">
      <SettingField
        label="Budget level"
        info={`Who divides the money. Pick campaign and Meta splits it across your ${sets}, giving more to whichever is doing better. Pick ad sets and you set each amount yourself, and it stays where you put it.`}
      >
        <SelectDrawer
          title="Budget level"
          description="Meta's two budget models. The campaign version optimizes for the campaign's total result; the ad set version protects each test from being starved by a faster-spending neighbour."
          value={isAbo ? "adset" : "campaign"}
          options={BUDGET_LEVELS}
          disabled={!isEditable}
          onChange={onSaveBudgetLevel}
        />
      </SettingField>

      {isAbo ? (
        <SettingField
          label="Ad set budgets"
          needed={needsBudget}
          info="You set an amount on each ad set, and the campaign spends all of them added together. Raising one raises your total daily spend rather than taking money from the others."
        >
          <DrawerField
            value={adSetTotalCents > 0
              ? `${money(adSetTotalCents)} ${isLifetime ? "total" : "a day"} across ${sets}`
              : "Not set"}
            disabled={!isEditable}
            onOpen={onEditAdSetBudgets}
          />
        </SettingField>
      ) : (
        <>
          <SettingField
            label="Budget"
            info="Daily spends the same amount every day until you pause it. Lifetime is one total for the whole run that Meta spreads across your dates, so it needs an end date."
          >
            <SelectDrawer
              title="Budget type"
              description="How Meta is allowed to pace your spend. Switching carries the pace over, so a daily amount becomes the equivalent total rather than a cut."
              value={isLifetime ? "lifetime" : "daily"}
              options={CADENCES}
              disabled={!isEditable}
              onChange={onSaveCadence}
            />
          </SettingField>

          <SettingField
            label={isLifetime ? "Total amount" : "Daily amount"}
            htmlFor="campaign-budget-amount"
            needed={needsBudget}
            info={budgetInfo({ isLifetime, amountCents, durationDays })}
          >
            <MoneyInput
              id="campaign-budget-amount"
              cents={amountCents}
              disabled={!isEditable}
              suffix={isLifetime ? "total" : "per day"}
              placeholder={isLifetime ? "1500" : "100"}
              onSave={onSaveBudget}
            />
          </SettingField>
        </>
      )}

      <SettingField
        label="Schedule"
        needed={needsSchedule}
        info="When the campaign runs. Nothing spends until you press launch, so you can leave the start date empty."
      >
        <DrawerField value={formatSchedule(schedule)} disabled={!isEditable} onOpen={onEditSchedule} />
      </SettingField>

      {/* Meta takes the bid strategy on the ad sets under ABO — so it is edited
          there, on the object that carries it. */}
      {!isAbo && (
        <BidStrategyFields
          bidStrategy={bidStrategy}
          bidCapCents={bidCapCents}
          isEditable={isEditable}
          onSave={onSaveBidStrategy}
        />
      )}

      {isAbo && adSetCount > 1 && (
        <SettingField
          label="Ad set budget sharing"
          info="Lets an ad set give up to 20% of its daily budget to another one that is doing better. It also makes a fair comparison harder, because whichever starts well ends up with more money and more results behind it."
        >
          <InlineToggle
            id="campaign-budget-sharing"
            label={budgetSharing ? "On" : "Off"}
            checked={Boolean(budgetSharing)}
            disabled={!isEditable}
            onChange={onSaveBudgetSharing}
          />
        </SettingField>
      )}

      <SettingField
        label="Campaign spending limit"
        htmlFor="campaign-spend-cap"
        info="The most this campaign can ever spend in total, however long it runs. Optional."
      >
        <MoneyInput
          id="campaign-spend-cap"
          cents={spendCapCents}
          allowEmpty
          disabled={!isEditable}
          placeholder="No limit"
          suffix="total"
          onSave={onSaveSpendCap}
        />
      </SettingField>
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

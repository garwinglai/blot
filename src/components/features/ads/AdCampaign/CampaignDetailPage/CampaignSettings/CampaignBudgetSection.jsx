"use client";

import {
  SettingsSection, SettingField, MoneyInput, SelectDrawer, DrawerField, InlineToggle,
} from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import { formatSchedule } from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/editors/ScheduleEditor";

const BID_STRATEGIES = [
  { value: "LOWEST_COST_WITHOUT_CAP", label: "Highest volume", description: "Spend the whole budget on as many results as it can get. Cost per result moves with the auction." },
  { value: "COST_CAP", label: "Cost per result goal", description: "Average out to about your number. Meta buys fewer results rather than expensive ones, so it may underspend." },
  { value: "LOWEST_COST_WITH_BID_CAP", label: "Bid cap", description: "A hard ceiling on each auction bid. For buyers who know their numbers — it will not spend the budget if the ceiling is low." },
];
const CADENCES = [
  { value: "daily", label: "Daily budget", description: "A set amount each day, running until you pause it." },
  { value: "lifetime", label: "Lifetime budget", description: "One total, paced by Meta across the run. Needs an end date." },
];
const isCap = (s) => s === "COST_CAP" || s === "LOWEST_COST_WITH_BID_CAP";

/**
 * Meta's campaign budget step: Advantage campaign budget, the budget itself, the
 * schedule, the bid strategy and the spending limit.
 *
 * ⚠️ THE CADENCE AND THE AMOUNT ARE ONE DECISION AND SAVE THROUGH ONE TRANSFORM.
 * Switching daily to lifetime carries the spend PACE across, so $100 a day over
 * 14 days becomes $1,400 total rather than $1,400 becoming $100. The caller owns
 * that conversion (buildBudgetUpdate / convertBudgetCadence) so the chat's edit
 * path and this form can never write it two different ways.
 */
export default function CampaignBudgetSection({
  budgetLevel, adSetCount, period, dailyCents, lifetimeCents, durationDays, schedule,
  bidStrategy, bidCapCents, spendCapCents, needsBudget = false, needsSchedule = false, isEditable,
  onSaveBudgetLevel, onSaveBudget, onSaveCadence, onSaveBidStrategy, onSaveSpendCap, onEditSchedule,
}) {
  const isLifetime = period === "lifetime" || period === "total";
  const advantageOn = budgetLevel !== "adset";
  const amountCents = isLifetime ? lifetimeCents : dailyCents;

  return (
    <SettingsSection title="Campaign budget">
      <SettingField
        label="Advantage campaign budget"
        info={`One budget held at the campaign, which Meta moves to whichever of your ${adSetCount === 1 ? "ad set" : `${adSetCount} ad sets`} is working. Turn it off and each ad set holds its own budget and keeps it, whether or not it is the one performing.`}
      >
        <InlineToggle
          id="campaign-advantage-budget"
          label={advantageOn ? "On" : "Off"}
          checked={advantageOn}
          disabled={!isEditable}
          onChange={(next) => onSaveBudgetLevel(next ? "campaign" : "adset")}
        />
      </SettingField>

      <SettingField
        label="Budget"
        info="Daily spends a set amount every day until you pause. Lifetime spends one total across the run and lets Meta spend more on the days that work, but it needs an end date."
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

      <SettingField
        label="Schedule"
        needed={needsSchedule}
        info="When the campaign runs. Campaigns push to Meta paused and start when you activate them, so a start date is optional. A lifetime budget needs an end date to pace against."
      >
        <DrawerField value={formatSchedule(schedule)} disabled={!isEditable} onOpen={onEditSchedule} />
      </SettingField>

      <SettingField
        label="Campaign bid strategy"
        info="How Meta bids in the auction. Highest volume spends your budget for as many results as it can get. A goal or a cap holds your cost down and buys fewer."
      >
        <SelectDrawer
          title="Campaign bid strategy"
          description="How hard Meta bids for each result. The trade is always the same: control your cost and buy less, or spend the budget and let the auction set the price."
          value={bidStrategy || "LOWEST_COST_WITHOUT_CAP"}
          options={BID_STRATEGIES}
          disabled={!isEditable}
          onChange={(next) => onSaveBidStrategy(next, isCap(next) ? bidCapCents : null)}
        />
      </SettingField>

      {isCap(bidStrategy) && (
        <SettingField
          label={bidStrategy === "COST_CAP" ? "Cost per result goal" : "Bid cap"}
          htmlFor="campaign-bid-cap"
          info={bidStrategy === "COST_CAP"
            ? "Meta averages out to about this per result. Set it below what a result is worth to you, or there is no margin in it."
            : "The most Meta will bid in any single auction. It is not a cost per result, and setting it too low stops delivery entirely."}
        >
          <MoneyInput
            id="campaign-bid-cap"
            cents={bidCapCents}
            disabled={!isEditable}
            onSave={(cents) => onSaveBidStrategy(bidStrategy, cents)}
          />
        </SettingField>
      )}

      <SettingField
        label="Campaign spending limit"
        htmlFor="campaign-spend-cap"
        info="An optional ceiling on what this campaign can ever spend, across its whole life. Leave it empty and the budget above is the only limit."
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
    ? "The whole amount Meta may spend across the run."
    : "Spent every day until you pause the campaign.";
  if (!amountCents || !durationDays) return base;
  const dollars = Math.round(amountCents / 100);
  return isLifetime
    ? `${base} That is about $${Math.round(dollars / durationDays).toLocaleString()} a day over ${durationDays} days.`
    : `${base} That is $${(dollars * durationDays).toLocaleString()} over ${durationDays} days at this pace.`;
}

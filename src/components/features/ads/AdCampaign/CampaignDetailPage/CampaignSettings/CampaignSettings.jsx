"use client";

import { useState } from "react";
import { useMetaPages } from "@/hooks/meta/useMetaPages";
import { assessABTestViability } from "@/playbooks/abTest";
import {
  buildObjectiveUpdate, buildBudgetLevelUpdate, buildBidStrategyUpdate, buildBudgetSharingUpdate,
  buildBudgetUpdate, convertBudgetCadence, buildSpecialAdCategoriesUpdate,
  buildBudgetSchedulesUpdate,
} from "@/lib/ads/plan/planEditTransforms";
import { campaignScheduleSummary } from "@/lib/ads/plan/scheduleSummary";
import { buildAdSetBudgetsUpdate } from "@/lib/ads/plan/adSetEditTransforms";
import { getAdSets } from "@/lib/ads/plan/adSetAccessors";
import { missingForCampaign } from "@/lib/ads/plan/completeness";
import { getPlanAdAccountId } from "@/lib/ads/plan/planAccessors";
import { pickBudgetContext } from "../PlanBriefView/v5/PlanContext/planContextHelpers";
import CampaignDetailsSection from "./CampaignDetailsSection";
import CampaignBudgetSection from "./CampaignBudgetSection";
import BudgetSchedulesEditor from "../PlanBriefView/v5/PlanContext/editors/BudgetSchedulesEditor";
import AdSetBudgetsEditor from "../PlanAdSetsTab/AdSetBudgetsEditor";

/**
 * The campaign's settings, in Meta's shape: Campaign details, Campaign budget,
 * and the ad-level fields Blot holds once.
 *
 * ⚠️ SETTINGS ONLY. THE ARGUMENT FOR THEM LIVES ON THE PLAN. Every field here is
 * written to Meta at launch, and the page is Ads Manager's own form so a buyer
 * can check Blot's work against the thing they already know how to read. Why
 * this budget, why these angles, what it should return — that is the brief, one
 * click up the tree, and repeating it here would make a form into an essay.
 *
 * ⚠️ ONE PAGE, WHOEVER BUILT THE CAMPAIGN. A hand-built draft arrives with the
 * objective, the budget and the schedule empty and a Blot-built one arrives with
 * them filled, and that is the ONLY difference the owner should be able to see:
 * the same fields in the same order, the empty ones ringed and labelled "Needs
 * your input" by completeness. An empty field used to get a card of its own
 * above the form (ObjectiveSetupCard, now gone) — which asked the objective
 * twice, since the field below it was on the page the whole time, and made the
 * manual path read as a different, lesser screen.
 */
export default function CampaignSettings({ plan, vm, v5, isEditable, updatePlan }) {
  const [picker, setPicker] = useState(null);
  const open = (name) => () => setPicker(name);

  const planData = plan?.plan_data || {};
  // Only to name the ad account this campaign launches from. The identity it
  // decides — which Page and Instagram the ads post as — is edited on the ad,
  // where Meta puts it.
  const { adAccountName, adAccountId } = useMetaPages({
    adAccountId: getPlanAdAccountId(planData),
  });
  const campaign = v5?.campaigns?.[0];
  const objective = campaign?.objective || v5?.objective;
  const budget = pickBudgetContext({ planData, vm });

  const period = planData.budget_period === "lifetime" || planData.budget_period === "total" ? "lifetime" : "daily";
  const lifetimeCents = planData.lifetime_budget_cents
    ?? (period === "lifetime" ? planData.budget_cents : null) ?? null;
  const budgetLevel = campaign?.budget_level || planData.budget_level || "campaign";
  const adSets = getAdSets(planData);
  const adSetTotalCents = adSets.reduce((sum, a) => sum + (Number(a?.budget_cents) || 0), 0);

  /**
   * ⚠️ FLIPPING TO AD SET BUDGETS SEEDS THE AMOUNTS AND THEN ASKS. Meta will not
   * take an ad set that has no budget of its own, so the switch writes each one
   * its current share first — the campaign spends exactly what it did a second
   * ago — and opens the panel so the owner can move the money. Ads Manager
   * demands the numbers before it lets you leave; seeding and asking gets the
   * same guarantee without holding the page hostage.
   */
  const saveBudgetLevel = (level) => {
    const written = updatePlan(buildBudgetLevelUpdate(planData, level));
    if (level === "adset") setPicker("adSetBudgets");
    return written;
  };

  /**
   * ⚠️ No `regenerate` until there is a budget. The server's "goal" pass recomputes
   * budget-derived fields off `pd.budget_cents || 5000`, so on a draft with no budget
   * it would stamp a $50/day budget the owner never chose.
   */
  const saveObjective = (next) => {
    const hasBudget = Number(planData.daily_budget_cents || planData.budget_cents || 0) > 0;
    return updatePlan(buildObjectiveUpdate(planData, next), hasBudget ? { regenerate: ["goal"] } : {});
  };

  // Flipping the cadence carries the spend pace, so the amount means the same
  // thing before and after. See convertBudgetCadence.
  const saveCadence = (next) => {
    const current = period === "lifetime" ? lifetimeCents : budget.dailyCents;
    const cents = convertBudgetCadence(current, { from: period, to: next, durationDays: budget.durationDays });
    if (!cents) return updatePlan({ budget_period: next === "lifetime" ? "lifetime" : "daily" });
    return updatePlan(buildBudgetUpdate(planData, { period: next, cents, durationDays: budget.durationDays }));
  };

  // What the draft cannot launch without, from the one module that answers it.
  const missing = new Set(missingForCampaign(planData).map((m) => m.key));

  /**
   * ⚠️ NO ROW WHEN THERE IS NOTHING TO JUDGE ON. assessABTestViability answers
   * "not worth running" for a campaign with no budget and no cost per sale — a
   * safe DEFAULT, not a read, and its own reason says as much ("there isn't
   * enough budget or cost-per-sale detail here to judge"). Rendered, the label
   * said one thing and the note behind the "i" said the opposite, and it only
   * ever happened on a hand-built draft, where the budget is blank until the
   * owner fills it in. So the row waits until it has an answer.
   */
  const abTestRead = objective === "OUTCOME_SALES"
    ? assessABTestViability({
        dailyBudgetCents: budget.dailyCents,
        // Whether a test can be read is about what the budget BUYS, so it sizes on the expected cost.
        targetCpaCents: planData.commitment?.expected_cost_per_result_cents ?? planData.economics?.target_cpa_cents,
        durationDays: budget.durationDays,
      })
    : null;
  const abTest = abTestRead?.reasonCode === "insufficient_data" ? null : abTestRead;

  return (
    <div className="@container/form min-w-0 max-w-[46rem] space-y-6">
      <CampaignDetailsSection
        adAccountName={adAccountName}
        adAccountId={adAccountId}
        objective={objective}
        specialAdCategories={campaign?.special_ad_categories?.length ? campaign.special_ad_categories : v5?.specialAdCategories}
        abTest={abTest}
        needsObjective={missing.has("objective")}
        isEditable={isEditable}
        onSaveObjective={saveObjective}
        onSaveSpecialAdCategories={(next) => updatePlan(buildSpecialAdCategoriesUpdate(planData, next))}
      />

      <CampaignBudgetSection
        budgetLevel={budgetLevel}
        adSetCount={adSets.length}
        adSetTotalCents={adSetTotalCents}
        budgetSharing={campaign?.adset_budget_sharing ?? planData.adset_budget_sharing ?? false}
        period={period}
        dailyCents={budget.dailyCents}
        lifetimeCents={lifetimeCents}
        durationDays={budget.durationDays}
        /* ⚠️ THE ROLLUP, NOT THE PLAN'S OWN FIELD. Meta derives a campaign's dates from its
           ad sets, so this says what the ad sets come to — and says so plainly when they
           disagree, rather than showing the first one's flight as if it were the campaign's. */
        scheduleSummary={campaignScheduleSummary(planData, adSets)}
        budgetSchedules={planData.budget_schedules}
        bidStrategy={campaign?.bid_strategy || "LOWEST_COST_WITHOUT_CAP"}
        bidCapCents={campaign?.bid_amount_cents ?? null}
        spendCapCents={campaign?.spend_cap_cents ?? planData.spend_cap_cents ?? null}
        needsBudget={missing.has("budget")}
        isEditable={isEditable}
        onSaveBudgetLevel={saveBudgetLevel}
        onSaveBudget={(cents) => updatePlan(buildBudgetUpdate(planData, { period, cents, durationDays: budget.durationDays }))}
        onSaveCadence={saveCadence}
        onSaveBidStrategy={(strategy, capCents) => updatePlan(buildBidStrategyUpdate(planData, strategy, capCents))}
        onSaveSpendCap={(cents) => updatePlan({ spend_cap_cents: cents })}
        onSaveBudgetSharing={(on) => updatePlan(buildBudgetSharingUpdate(planData, on))}
        onEditAdSetBudgets={open("adSetBudgets")}
        onEditBudgetSchedules={open("budgetSchedules")}
      />

      <AdSetBudgetsEditor
        isOpen={picker === "adSetBudgets"}
        onClose={() => setPicker(null)}
        planData={planData}
        onSave={(cents) => {
          updatePlan(buildAdSetBudgetsUpdate(planData, cents));
          setPicker(null);
        }}
      />

      {/* Under a campaign budget the periods hang off the campaign; under ad set budgets
          they hang off each ad set and are edited there. Meta's rule, not ours. */}
      <BudgetSchedulesEditor
        isOpen={picker === "budgetSchedules"}
        onClose={() => setPicker(null)}
        schedules={planData.budget_schedules}
        baseCents={budget.dailyCents}
        onSave={(rows) => {
          updatePlan(buildBudgetSchedulesUpdate(planData, rows));
          setPicker(null);
        }}
      />
    </div>
  );
}

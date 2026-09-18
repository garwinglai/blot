"use client";

import { useState } from "react";
import { useMetaPages } from "@/hooks/meta/useMetaPages";
import { assessABTestViability } from "@/playbooks/abTest";
import {
  buildObjectiveUpdate, buildBudgetLevelUpdate, buildBidStrategyUpdate,
  buildBudgetUpdate, convertBudgetCadence, buildSpecialAdCategoriesUpdate,
} from "@/lib/ads/plan/planEditTransforms";
import { missingForCampaign } from "@/lib/ads/plan/completeness";
import { pickBudgetContext } from "../PlanBriefView/v5/PlanContext/planContextHelpers";
import ObjectiveSetupCard from "../PlanBriefView/v5/ObjectiveSetupCard";
import CampaignDetailsSection from "./CampaignDetailsSection";
import CampaignBudgetSection from "./CampaignBudgetSection";
import EveryAdSection from "./EveryAdSection";
import CampaignPickers from "./CampaignPickers";

/**
 * The campaign's settings, in Meta's shape: Campaign details, Campaign budget,
 * and the ad-level fields Blot holds once.
 *
 * ⚠️ SETTINGS ONLY. THE ARGUMENT FOR THEM LIVES ON THE PLAN. Every field here is
 * written to Meta at launch, and the page is Ads Manager's own form so a buyer
 * can check Blot's work against the thing they already know how to read. Why
 * this budget, why these angles, what it should return — that is the brief, one
 * click up the tree, and repeating it here would make a form into an essay.
 */
export default function CampaignSettings({ plan, vm, v5, isEditable, updatePlan }) {
  const [picker, setPicker] = useState(null);
  const open = (name) => () => setPicker(name);
  const { connectedPageName } = useMetaPages();

  const planData = plan?.plan_data || {};
  const campaign = v5?.campaigns?.[0];
  const objective = campaign?.objective || v5?.objective;
  const budget = pickBudgetContext({ planData, vm });

  const period = planData.budget_period === "lifetime" || planData.budget_period === "total" ? "lifetime" : "daily";
  const lifetimeCents = planData.lifetime_budget_cents
    ?? (period === "lifetime" ? planData.budget_cents : null) ?? null;
  const budgetLevel = campaign?.budget_level || planData.budget_level || "campaign";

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

  const abTest = objective === "OUTCOME_SALES"
    ? assessABTestViability({
        dailyBudgetCents: budget.dailyCents,
        targetCpaCents: planData.economics?.target_cpa_cents,
        durationDays: budget.durationDays,
      })
    : null;

  return (
    <div className="min-w-0 max-w-[46rem] space-y-6">
      {/* The first decision, asked here rather than in a modal on the way in. It
          stands in for the objective field until there is one to show. */}
      {!objective && isEditable && <ObjectiveSetupCard onSave={saveObjective} />}

      <CampaignDetailsSection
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
        adSetCount={Array.isArray(campaign?.ad_sets) ? campaign.ad_sets.length : 0}
        period={period}
        dailyCents={budget.dailyCents}
        lifetimeCents={lifetimeCents}
        durationDays={budget.durationDays}
        schedule={planData.schedule || vm?.campaign?.schedule || null}
        bidStrategy={campaign?.bid_strategy || "LOWEST_COST_WITHOUT_CAP"}
        bidCapCents={campaign?.bid_amount_cents ?? null}
        spendCapCents={campaign?.spend_cap_cents ?? planData.spend_cap_cents ?? null}
        needsBudget={missing.has("budget")}
        needsSchedule={missing.has("schedule")}
        isEditable={isEditable}
        onSaveBudgetLevel={(level) => updatePlan(buildBudgetLevelUpdate(planData, level))}
        onSaveBudget={(cents) => updatePlan(buildBudgetUpdate(planData, { period, cents, durationDays: budget.durationDays }))}
        onSaveCadence={saveCadence}
        onSaveBidStrategy={(strategy, capCents) => updatePlan(buildBidStrategyUpdate(planData, strategy, capCents))}
        onSaveSpendCap={(cents) => updatePlan({ spend_cap_cents: cents })}
        onEditSchedule={open("schedule")}
      />

      <EveryAdSection
        planData={planData}
        connectedPageName={connectedPageName}
        isEditable={isEditable}
        onEditIdentity={open("identity")}
      />

      <CampaignPickers
        picker={picker}
        onClose={() => setPicker(null)}
        planData={planData}
        schedule={planData.schedule || vm?.campaign?.schedule || null}
        updatePlan={updatePlan}
      />
    </div>
  );
}

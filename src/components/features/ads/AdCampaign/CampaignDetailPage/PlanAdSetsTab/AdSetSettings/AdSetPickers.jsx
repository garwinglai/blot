"use client";

import RegionEditor from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/editors/RegionEditor";
import AdSetCustomAudiencesEditor from "../AdSetCustomAudiencesEditor";
import AdSetDetailedTargetingEditor from "../AdSetDetailedTargetingEditor";
import AdSetLanguagesEditor from "../AdSetLanguagesEditor";
import AdSetPlacementsEditor from "../AdSetPlacementsEditor";
import AdSetDaypartingEditor from "../AdSetDaypartingEditor";
import AdSetBudgetsEditor from "../AdSetBudgetsEditor";
import AdSetSpendLimitsEditor from "../AdSetSpendLimitsEditor";
import ScheduleEditor from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/editors/ScheduleEditor";
import BudgetSchedulesEditor from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/editors/BudgetSchedulesEditor";
import { effectiveAdSetSchedule } from "@/lib/ads/plan/scheduleSummary";

/**
 * The settings whose editor is a screen, not a value: a map, three searches, an hour grid,
 * and every ad set's budget at once. They keep the modals they always had — inlining a
 * typeahead would make the page jump under the reader every time a result lands.
 *
 * ⚠️ THE EDITORS ARE SHARED AND THE SAVE IS NOT, WHICH IS THE WHOLE POINT OF `onApply`. The
 * same seven screens serve a draft, where a change writes to plan_data and nothing happens
 * until launch, and the Setup tab, where it goes straight to Meta and starts costing money.
 * They produce the SAME semantic answer either way — "these interests", "this radius" — so
 * the answer comes out here and the caller decides what it means. Binding the plan
 * transforms inside this file, which is what it used to do, is what forced the live page to
 * grow its own copy of every modal.
 *
 * `onApply(kind, payload)` may return a promise. Kinds: geo, interests, customAudiences,
 * excludedAudiences, languages, placements, adSetBudgets, spendLimits, dayparting, schedule,
 * budgetSchedules.
 *
 * ⚠️ TARGETED AND EXCLUDED LISTS OPEN THE SAME EDITOR ON DIFFERENT HALVES. They are one Meta
 * field and two decisions (an exclusion is obeyed under Advantage+, a targeted list is not),
 * so the settings page gives them a row each and `mode` scopes the screen. Both save the
 * same { include, exclude } pair, which is why they share one `onApply` kind downstream.
 *
 * ⚠️ THE BUDGET PANEL IS THE CAMPAIGN'S, OPENED FROM AN AD SET. Under ABO one ad set's amount
 * only means something beside its siblings' — the campaign spends their sum — so editing from
 * here shows all of them, exactly as it does from campaign settings.
 */
export default function AdSetPickers({ picker, onClose, index, adSet, planData, onApply }) {
  const isLifetime = planData?.budget_period === "lifetime" || planData?.budget_period === "total";
  const apply = (kind) => (payload) => onApply(kind, payload);

  return (
    <>
      <RegionEditor
        isOpen={picker === "region"}
        onClose={onClose}
        planData={planData}
        adSet={adSet}
        adSetIndex={index}
        onIntent={apply("geo")}
      />
      <AdSetDetailedTargetingEditor
        isOpen={picker === "interests"}
        adSet={adSet}
        onClose={onClose}
        onSave={apply("interests")}
      />
      <AdSetCustomAudiencesEditor
        isOpen={picker === "customAudiences"}
        adSet={adSet}
        mode="target"
        onClose={onClose}
        onSave={apply("customAudiences")}
      />
      <AdSetCustomAudiencesEditor
        isOpen={picker === "excludedAudiences"}
        adSet={adSet}
        mode="exclude"
        onClose={onClose}
        onSave={apply("customAudiences")}
      />
      <AdSetLanguagesEditor
        isOpen={picker === "languages"}
        adSet={adSet}
        onClose={onClose}
        onSave={apply("languages")}
      />
      {/* The drawer's Save does not dismiss itself — the editors that write through it close
          on the way out, so the page behind shows the result. */}
      <AdSetPlacementsEditor
        isOpen={picker === "placements"}
        adSet={adSet}
        onClose={onClose}
        onSave={async (payload) => { await onApply("placements", payload); onClose(); }}
      />
      <AdSetBudgetsEditor
        isOpen={picker === "adSetBudgets"}
        onClose={onClose}
        planData={planData}
        onSave={async (cents) => { await onApply("adSetBudgets", cents); onClose(); }}
      />
      <AdSetSpendLimitsEditor
        isOpen={picker === "spendLimits"}
        onClose={onClose}
        adSet={adSet}
        onSave={apply("spendLimits")}
      />
      <AdSetDaypartingEditor
        isOpen={picker === "dayparting"}
        adSet={adSet}
        isLifetime={isLifetime}
        onClose={onClose}
        onSave={apply("dayparting")}
      />
      {/* The flight is Meta's ad set field, so it is edited here. The modal hands back the
          campaign-shaped payload it always did and the caller takes the schedule half. */}
      <ScheduleEditor
        isOpen={picker === "schedule"}
        onClose={onClose}
        schedule={effectiveAdSetSchedule(planData, adSet)}
        title="Ad set schedule"
        description="When this ad set runs. Other ad sets can run on different dates — change any field and the others recompute."
        onSave={apply("schedule")}
      />
      <BudgetSchedulesEditor
        isOpen={picker === "budgetSchedules"}
        onClose={onClose}
        scope="adset"
        schedules={adSet?.budget_schedules}
        baseCents={Number(adSet?.budget_cents) || 0}
        onSave={async (rows) => { await onApply("budgetSchedules", rows); onClose(); }}
      />
    </>
  );
}

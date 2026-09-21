"use client";

import RegionEditor from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/editors/RegionEditor";
import AdSetCustomAudiencesEditor from "../AdSetCustomAudiencesEditor";
import AdSetDetailedTargetingEditor from "../AdSetDetailedTargetingEditor";
import AdSetLanguagesEditor from "../AdSetLanguagesEditor";
import AdSetPlacementsEditor from "../AdSetPlacementsEditor";
import AdSetDaypartingEditor from "../AdSetDaypartingEditor";
import AdSetBudgetsEditor from "../AdSetBudgetsEditor";
import AdSetSpendLimitsEditor from "../AdSetSpendLimitsEditor";
import {
  buildAdSetCustomAudiencesUpdate, buildAdSetInterestsUpdate, buildAdSetBudgetsUpdate,
  buildAdSetSpendLimitsUpdate,
  buildAdSetLanguagesUpdate, buildAdSetPlacementsUpdate, buildAdSetDaypartingUpdate,
} from "@/lib/ads/plan/adSetEditTransforms";

/**
 * The settings whose editor is a screen, not a value: a map, three searches, an
 * hour grid, and every ad set's budget at once. They keep the modals they always
 * had — inlining a typeahead would make the page jump under the reader every
 * time a result lands.
 *
 * ⚠️ THE BUDGET PANEL IS THE CAMPAIGN'S, OPENED FROM AN AD SET. Under ABO one
 * ad set's amount only means something beside its siblings' — the campaign
 * spends their sum — so editing from here shows all of them, exactly as it does
 * from campaign settings.
 *
 * Gathered here so the settings page reads as sections and controls, with one
 * import for everything that opens on top of it.
 */
export default function AdSetPickers({ picker, onClose, index, adSet, planData, onSave }) {
  const isLifetime = planData?.budget_period === "lifetime" || planData?.budget_period === "total";
  return (
    <>
      <RegionEditor
        isOpen={picker === "region"}
        onClose={onClose}
        planData={planData}
        adSet={adSet}
        adSetIndex={index}
        onSave={onSave}
      />
      <AdSetDetailedTargetingEditor
        isOpen={picker === "interests"}
        adSet={adSet}
        onClose={onClose}
        onSave={(interests) => onSave(buildAdSetInterestsUpdate(planData, index, interests))}
      />
      <AdSetCustomAudiencesEditor
        isOpen={picker === "customAudiences"}
        adSet={adSet}
        onClose={onClose}
        onSave={(payload) => onSave(buildAdSetCustomAudiencesUpdate(planData, index, payload))}
      />
      <AdSetLanguagesEditor
        isOpen={picker === "languages"}
        adSet={adSet}
        onClose={onClose}
        onSave={(locales) => onSave(buildAdSetLanguagesUpdate(planData, index, locales))}
      />
      {/* The drawer's Save does not dismiss itself — the editors that write
          through it close on the way out, so the page behind shows the result. */}
      <AdSetPlacementsEditor
        isOpen={picker === "placements"}
        adSet={adSet}
        onClose={onClose}
        onSave={(payload) => { onSave(buildAdSetPlacementsUpdate(planData, index, payload)); onClose(); }}
      />
      <AdSetBudgetsEditor
        isOpen={picker === "adSetBudgets"}
        onClose={onClose}
        planData={planData}
        onSave={(cents) => { onSave(buildAdSetBudgetsUpdate(planData, cents)); onClose(); }}
      />
      <AdSetSpendLimitsEditor
        isOpen={picker === "spendLimits"}
        onClose={onClose}
        adSet={adSet}
        onSave={(limits) => { onSave(buildAdSetSpendLimitsUpdate(planData, index, limits)); onClose(); }}
      />
      <AdSetDaypartingEditor
        isOpen={picker === "dayparting"}
        adSet={adSet}
        isLifetime={isLifetime}
        onClose={onClose}
        onSave={(window) => onSave(buildAdSetDaypartingUpdate(planData, index, window))}
      />
    </>
  );
}

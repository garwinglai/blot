"use client";

import RegionEditor from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/editors/RegionEditor";
import AdSetCustomAudiencesEditor from "../AdSetCustomAudiencesEditor";
import AdSetDetailedTargetingEditor from "../AdSetDetailedTargetingEditor";
import AdSetLanguagesEditor from "../AdSetLanguagesEditor";
import AdSetPlacementsEditor from "../AdSetPlacementsEditor";
import AdSetDaypartingEditor from "../AdSetDaypartingEditor";
import {
  buildAdSetCustomAudiencesUpdate, buildAdSetInterestsUpdate,
  buildAdSetLanguagesUpdate, buildAdSetPlacementsUpdate, buildAdSetDaypartingUpdate,
} from "@/lib/ads/plan/adSetEditTransforms";

/**
 * The five settings whose editor is a screen, not a value: a map, three searches
 * and an hour grid. They keep the modals they always had — inlining a typeahead
 * would make the page jump under the reader every time a result lands.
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
      <AdSetPlacementsEditor
        isOpen={picker === "placements"}
        adSet={adSet}
        onClose={onClose}
        onSave={(payload) => onSave(buildAdSetPlacementsUpdate(planData, index, payload))}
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

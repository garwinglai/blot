"use client";

import { useState } from "react";
import ConversionSection from "./ConversionSection";
import BudgetScheduleSection from "./BudgetScheduleSection";
import AudienceSection from "./AudienceSection";
import DeliverySection from "./DeliverySection";
import EstimateRail from "./EstimateRail";
import AdSetPickers from "./AdSetPickers";
import { buildAdSetName } from "@/lib/ads/plan/naming";
import { normalizeToBlotObjective } from "@/lib/ads/business/objectiveMapping";
import {
  buildAdSetAudienceUpdate, buildAdSetBudgetUpdate, buildAdSetPlacementsUpdate,
  buildAdSetOptimizationEventUpdate, buildAdSetAttributionUpdate, buildAdSetPixelUpdate,
} from "@/lib/ads/plan/adSetEditTransforms";

/**
 * One ad set's settings, in Meta's shape: Conversion, Budget & schedule,
 * Audience, Placements, Optimization & delivery, with the estimate rail beside
 * them.
 *
 * ⚠️ THE FIELD NAMES AND THEIR ORDER ARE ADS MANAGER'S, DELIBERATELY. This page
 * is settings, not a brief — the reasoning lives on the Plan page. A buyer who
 * has built a campaign in Ads Manager should be able to read what Blot chose
 * without learning a second vocabulary for the same Meta object.
 *
 * Everything edits in place. The four things that need a search box or a map —
 * region, custom audiences, detailed targeting, languages (and the hour grid) —
 * keep the pickers they already had, opened from the field.
 *
 * ⚠️ THE ESTIMATES ARE THE LEFT COLUMN AND THEY STICK. They are the answer to
 * "what does this buy", so they hold the position the eye starts from and stay
 * on screen while the form scrolls under them. Below ~820px there is no room
 * for two columns: the rail drops BELOW the form (flex-col-reverse against its
 * DOM order), because a narrow panel should lose the estimates before it loses
 * the settings.
 *
 * ⚠️ 660px IS MEASURED ON THE PANE, NOT THE WINDOW. The builder's nav rail (176px
 * by default, wider for a long campaign name) and the pane's own padding come off
 * first, so the pane runs ~200px narrower than the panel around it. A breakpoint
 * picked off the window is how this ended up stacked on a screen with room for
 * two columns.
 */
export default function AdSetSettings({
  index, adSet, plan, planData, destination, isEditable = true, missing = [],
  onSetDestination, onSave, onGoToCampaign,
}) {
  const needs = new Set(missing.map((m) => m.key));
  const [picker, setPicker] = useState(null);
  const open = (name) => () => setPicker(name);
  const close = () => setPicker(null);

  const isLeads = normalizeToBlotObjective(planData?.objective) === "LEADS";
  const metaObjective = planData?.campaigns?.[0]?.objective || null;
  const budgetLevel = planData?.campaigns?.[0]?.budget_level || planData?.budget_level || "campaign";

  return (
    <div className="min-w-0">
      <div className="mb-4">
        <h2 className="text-[15px] font-semibold text-ink">Ad set {index + 1}</h2>
        <p className="mt-0.5 text-[12.5px] text-slate">{buildAdSetName(adSet, { planData })}</p>
      </div>

      <div className="flex min-w-0 flex-col-reverse gap-5 @min-[660px]/pane:flex-row @min-[660px]/pane:items-start">
        <EstimateRail plan={plan} adSet={adSet} adSetIndex={index} planData={planData} />

        <div className="min-w-0 flex-1 space-y-5">
          <ConversionSection
            adSet={adSet}
            plan={plan}
            planData={planData}
            destination={destination}
            isLeads={isLeads}
            metaObjective={metaObjective}
            isEditable={isEditable}
            needsDestination={needs.has("destination")}
            needsEvent={needs.has("optimization_event")}
            onSetDestination={onSetDestination}
            onSaveEvent={(event) => onSave(buildAdSetOptimizationEventUpdate(planData, index, event))}
            onSavePixel={(pixelId) => onSave(buildAdSetPixelUpdate(planData, index, pixelId))}
          />
          <BudgetScheduleSection
            adSet={adSet}
            planData={planData}
            budgetLevel={budgetLevel}
            isEditable={isEditable}
            onSaveBudget={(cents) => onSave(buildAdSetBudgetUpdate(planData, index, cents))}
            onEditDayparting={open("dayparting")}
            onGoToCampaign={onGoToCampaign}
          />
          <AudienceSection
            adSet={adSet}
            isEditable={isEditable}
            needsRegion={needs.has("geo")}
            onSaveAudience={(payload) => onSave(buildAdSetAudienceUpdate(planData, index, payload))}
            onEditRegion={open("region")}
            onEditInterests={open("interests")}
            onEditCustomAudiences={open("customAudiences")}
            onEditLanguages={open("languages")}
          />
          <DeliverySection
            adSet={adSet}
            metaObjective={metaObjective}
            isEditable={isEditable}
            onSavePlacements={(payload) => onSave(buildAdSetPlacementsUpdate(planData, index, payload))}
            onEditPlacements={open("placements")}
            onSaveAttribution={(key) => onSave(buildAdSetAttributionUpdate(planData, index, key))}
          />
        </div>
      </div>

      <AdSetPickers
        picker={picker}
        onClose={close}
        index={index}
        adSet={adSet}
        planData={planData}
        onSave={onSave}
      />
    </div>
  );
}

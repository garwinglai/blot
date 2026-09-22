"use client";

import { useState } from "react";
import ConversionSection from "./ConversionSection";
import BudgetScheduleSection from "./BudgetScheduleSection";
import AudienceSection from "./AudienceSection";
import DeliverySection from "./DeliverySection";
import AdSetPickers from "./AdSetPickers";
import { buildAdSetName } from "@/lib/ads/plan/naming";
import { buildAdSetNameUpdate } from "@/lib/ads/plan/adSetEditTransforms";
import { overrideFor } from "@/components/features/ads/AdCampaign/CampaignDetailPage/DraftBuilder/nodeEdit";
import { EditableName } from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import { normalizeToBlotObjective } from "@/lib/ads/business/objectiveMapping";
import {
  buildAdSetAudienceUpdate, buildAdSetOptimizationEventUpdate,
  buildAdSetAttributionUpdate, buildAdSetPixelUpdate, buildAdSetGeoUpdate,
  buildAdSetPerformanceGoalUpdate, buildAdSetIncrementalAttributionUpdate,
  buildAdSetCustomAudiencesUpdate, buildAdSetInterestsUpdate, buildAdSetBudgetsUpdate,
  buildAdSetSpendLimitsUpdate, buildAdSetLanguagesUpdate, buildAdSetPlacementsUpdate,
  buildAdSetDaypartingUpdate, buildAdSetScheduleUpdate, buildAdSetBudgetSchedulesUpdate,
} from "@/lib/ads/plan/adSetEditTransforms";
import { buildBidStrategyUpdate } from "@/lib/ads/plan/planEditTransforms";

/**
 * One ad set's settings, in Meta's shape: Conversion, Budget & schedule,
 * Audience, Placements, Optimization & delivery.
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
 * ⚠️ `@container/form` IS WHAT PUTS THE LABELS BESIDE THE VALUES. SettingField
 * measures this element, not the pane, so the ads tab's narrow columns keep the
 * stacked layout while a settings page this wide gets the two-column row.
 *
 * ⚠️ NO ESTIMATE RAIL. Meta's audience size and Blot's own projection used to
 * sit in a sticky left column here and are gone: a reach ceiling is not an
 * answer to "what does this buy", and a forecast belongs with the reasoning on
 * the Plan page rather than beside the fields you are editing. The settings get
 * the full width of the pane instead.
 */
export default function AdSetSettings({
  index, adSet, plan, planData, destination, isEditable = true, missing = [],
  onSetDestination, onSave, onGoToCampaign,
}) {
  const needs = new Set(missing.map((m) => m.key));
  const autoName = buildAdSetName({ ...adSet, name_override: null }, { planData });
  const [picker, setPicker] = useState(null);
  const open = (name) => () => setPicker(name);
  const close = () => setPicker(null);

  /**
   * The pickers hand back a semantic answer and this turns it into a plan patch. The Setup
   * tab hands the same answers to Meta instead — see AdSetPickers on why the binding is the
   * caller's rather than the modal stack's.
   */
  const applyPicker = (kind, payload) => {
    switch (kind) {
      case "geo": return onSave(buildAdSetGeoUpdate(planData, index, payload));
      case "interests": return onSave(buildAdSetInterestsUpdate(planData, index, payload));
      case "customAudiences": return onSave(buildAdSetCustomAudiencesUpdate(planData, index, payload));
      case "languages": return onSave(buildAdSetLanguagesUpdate(planData, index, payload));
      case "placements": return onSave(buildAdSetPlacementsUpdate(planData, index, payload));
      case "adSetBudgets": return onSave(buildAdSetBudgetsUpdate(planData, payload));
      case "spendLimits": return onSave(buildAdSetSpendLimitsUpdate(planData, index, payload));
      case "dayparting": return onSave(buildAdSetDaypartingUpdate(planData, index, payload));
      // ⚠️ THE SCHEDULE MODAL HANDS BACK THE CAMPAIGN-SHAPED PAYLOAD, so only its schedule
      // half is taken. `budget_period` in that payload belongs to the campaign's cadence and
      // writing it from an ad set would flip the whole plan's budget model.
      case "schedule": return onSave(buildAdSetScheduleUpdate(planData, index, payload?.schedule));
      case "budgetSchedules": return onSave(buildAdSetBudgetSchedulesUpdate(planData, index, payload));
      default: return undefined;
    }
  };

  const isLeads = normalizeToBlotObjective(planData?.objective) === "LEADS";
  const metaObjective = planData?.campaigns?.[0]?.objective || null;
  const budgetLevel = planData?.campaigns?.[0]?.budget_level || planData?.budget_level || "campaign";

  return (
    <div className="min-w-0">
      <div className="mb-4">
        <h2 className="text-[15px] font-semibold text-ink">Ad set {index + 1}</h2>
        {/* Clearing the field drops the override, so the name goes back to
            following the audience — which is what the placeholder shows. */}
        <div className="mt-0.5 text-[12.5px] text-slate">
          <EditableName
            value={buildAdSetName(adSet, { planData })}
            placeholder={autoName}
            disabled={!isEditable}
            title="Click to rename this ad set"
            onSave={(name) => onSave(buildAdSetNameUpdate(planData, index, overrideFor(name, autoName) || ""))}
          />
        </div>
      </div>

      <div className="@container/form min-w-0 space-y-5">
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
          onSaveGoal={(goal) => onSave(buildAdSetPerformanceGoalUpdate(planData, index, goal))}
        />
        <BudgetScheduleSection
          adSet={adSet}
          planData={planData}
          budgetLevel={budgetLevel}
          needsSchedule={needs.has("schedule")}
          onEditSchedule={open("schedule")}
          onEditBudgetSchedules={open("budgetSchedules")}
          bidStrategy={planData?.campaigns?.[0]?.bid_strategy || planData?.bid_strategy}
          bidCapCents={planData?.campaigns?.[0]?.bid_amount_cents ?? planData?.bid_amount_cents ?? null}
          isEditable={isEditable}
          onEditBudgets={open("adSetBudgets")}
          onEditSpendLimits={open("spendLimits")}
          onSaveBidStrategy={(strategy, capCents) => onSave(buildBidStrategyUpdate(planData, strategy, capCents))}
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
          onEditExcludedAudiences={open("excludedAudiences")}
          onEditLanguages={open("languages")}
        />
        <DeliverySection
          adSet={adSet}
          metaObjective={metaObjective}
          isEditable={isEditable}
          onEditPlacements={open("placements")}
          onSaveAttribution={(key) => onSave(buildAdSetAttributionUpdate(planData, index, key))}
          onSaveIncremental={(on) => onSave(buildAdSetIncrementalAttributionUpdate(planData, index, on))}
        />
      </div>

      <AdSetPickers
        picker={picker}
        onClose={close}
        index={index}
        adSet={adSet}
        planData={planData}
        onApply={applyPicker}
      />
    </div>
  );
}

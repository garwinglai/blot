"use client";

import { useState } from "react";
import ConversionSection from "../PlanAdSetsTab/AdSetSettings/ConversionSection";
import BudgetScheduleSection from "../PlanAdSetsTab/AdSetSettings/BudgetScheduleSection";
import AudienceSection from "../PlanAdSetsTab/AdSetSettings/AudienceSection";
import DeliverySection from "../PlanAdSetsTab/AdSetSettings/DeliverySection";
import AdSetPickers from "../PlanAdSetsTab/AdSetSettings/AdSetPickers";
import { PaneHeader } from "../SettingsKit";
import { adSetLocks } from "@/lib/ads/meta/liveEditability";
import { ageSummary, minimumAgeSummary } from "@/lib/ads/plan/adSetSummaries";
import { useBudgetSchedules } from "@/hooks/meta";
import { editAdSet } from "./liveWrite";
import SetupBudgetModal from "./SetupBudgetModal";
import { useSetupConfirm } from "./SetupConfirm";

/**
 * ⚠️ THE HANDLERS FOR LOCKED FIELDS ARE UNREACHABLE, NOT FORGOTTEN. A locked SettingField
 * renders its value as a div with no control on it, so nothing can call these. They exist
 * because the shared sections take the handler and the field either way, and a named noop
 * says "Meta will not take this" where a bare arrow reads as an unfinished wire.
 */
const metaWontTakeIt = () => {};

/**
 * One live ad set's settings — the SAME four sections the draft's Ad set step renders, and
 * the same seven editors behind them.
 *
 * ⚠️ WHAT IS GREYED OUT HERE IS META'S RULE, NOT BLOT'S CAUTION. The conversion event, the
 * pixel, the conversion location and the attribution window are immutable on a published ad
 * set (the event returns error 3260011, verified live), so they render as records with the
 * reason in the field's own note. Everything Ads Manager still lets you change — the
 * audience, the locations, the interests, the lists, the languages, the placements, the
 * budget, the limits, the hours — is live here and writes to Meta. lib/ads/meta/liveEditability
 * is the one table that decides which is which.
 *
 * ⚠️ EVERY TARGETING SAVE RESTARTS LEARNING AND THE PAGE SAYS SO ONCE, AT THE TOP. Fourteen
 * copies of the same warning is how a warning stops being read.
 */
export default function SetupAdSetPane({ adSet, planAdSet, campaign, index, plan = null, onChanged, onGoToCampaign }) {
  const [picker, setPicker] = useState(null);
  const [proposedBudget, setProposedBudget] = useState(null);
  const { confirm, modal } = useSetupConfirm();
  // Booked budget increases live on whichever object holds the money; under ad set budgets
  // that is this ad set. Read from Meta — nothing mirrors them locally.
  const { schedules: budgetSchedules, mutate: mutateSchedules } = useBudgetSchedules(adSet?.id);

  const campaignHoldsBudget = !!(campaign?.dailyBudget || campaign?.lifetimeBudget);
  const locks = adSetLocks(adSet, { campaignHoldsBudget });
  const metaObjective = campaign?.objectiveRaw || campaign?.objective || null;
  const isLeads = String(metaObjective).includes("LEADS");
  // The sections read a plan-shaped ad set (see fromLiveCampaign). `budget_period` is what
  // tells BudgetScheduleSection whether the hours grid is even available.
  const planData = {
    budget_period: adSet?.lifetimeBudget || campaign?.lifetimeBudget ? "lifetime" : "daily",
    budget_level: campaignHoldsBudget ? "campaign" : "adset",
    daily_budget_cents: campaign?.dailyBudget || null,
    /**
     * ⚠️ NO PLAN-LEVEL FLIGHT HERE, ON PURPOSE. Meta keeps start and end on the AD SET, and
     * adSetFromLive now reads them there, so BudgetScheduleSection finds this ad set's own
     * dates through effectiveAdSetSchedule. A campaign-shaped fallback would paper over an
     * ad set that genuinely runs different dates from its siblings.
     */
    schedule: null,
    objective: metaObjective,
  };
  // The sections read budget_schedules off the ad set; on a live one they come from Meta.
  const planAdSetWithSchedules = { ...(planAdSet || {}), budget_schedules: budgetSchedules };

  const saved = async (promise) => { await promise; onChanged?.(); };
  const write = (params) => saved(editAdSet(adSet.id, params));
  // What a learning restart here touches, for the warning (RelearnWarning).
  const relearnHere = {
    scope: "adset",
    campaignId: adSet.campaignId || campaign?.meta_campaign_id || null,
    adSetId: adSet.id,
    adSetName: adSet.name || null,
  };

  const ownBudgetCents = adSet?.dailyBudget || adSet?.lifetimeBudget || 0;

  /** The pickers hand back a semantic answer; here it goes to Meta instead of to a plan. */
  const applyPicker = (kind, payload) => {
    switch (kind) {
      case "geo": return write({ edit: "geo", intent: payload });
      case "interests": return write({ edit: "interests", interests: payload });
      // Both the targeted and the excluded row save the same { include, exclude } pair.
      case "customAudiences": return write({ edit: "custom_audiences", ...payload });
      case "languages": return write({ edit: "languages", locales: payload });
      case "placements": return write({ edit: "placements", ...payload });
      case "spendLimits": return write({ edit: "spend_limits", min_cents: payload?.minCents ?? null, max_cents: payload?.maxCents ?? null });
      case "dayparting": return write({ edit: "dayparting", window: payload });
      // editAdSet's "schedule" case drops a start date it cannot use on an ad set that has
      // already begun, so the whole payload travels and the executor decides.
      case "schedule": return write({
        edit: "schedule",
        start_date: payload?.schedule?.start_date || null,
        end_date: payload?.schedule?.end_date || null,
      });
      case "budgetSchedules": return saved(
        editAdSet(adSet.id, { edit: "budget_schedules", budget_schedules: payload }),
      ).then(() => mutateSchedules());
      // Under ad set budgets this ad set's own amount is the thing to change, and money goes
      // through the modal that states the step and what it costs.
      case "adSetBudgets": return setProposedBudget(ownBudgetCents);
      default: return undefined;
    }
  };

  return (
    <div className="min-w-0">
      <PaneHeader
        title={`Ad set ${index + 1}`}
        name={{
          value: adSet?.name || "",
          title: "Click to rename this ad set on Meta",
          onSave: (name) => write({ edit: "name", name }),
        }}
      />

      <div className="@container/form min-w-0 space-y-5">
        {/* `plan` only names the ad account whose pixels to list, which is why a campaign
            Blot imported (no plan) shows the pixel by id rather than by name. */}
        <ConversionSection
          adSet={planAdSetWithSchedules}
          plan={plan}
          planData={planData}
          destination={planAdSet?.conversion_location}
          isLeads={isLeads}
          metaObjective={metaObjective}
          isEditable
          locks={locks}
          onSetDestination={metaWontTakeIt}
          onSaveEvent={metaWontTakeIt}
          onSavePixel={metaWontTakeIt}
          onSaveGoal={metaWontTakeIt}
        />
        <BudgetScheduleSection
          adSet={planAdSetWithSchedules}
          planData={planData}
          budgetLevel={campaignHoldsBudget ? "campaign" : "adset"}
          bidStrategy={adSet?.bidStrategy}
          bidCapCents={adSet?.bidAmount || null}
          isEditable
          locks={locks}
          onEditBudgets={() => setProposedBudget(ownBudgetCents)}
          onEditSpendLimits={() => setPicker("spendLimits")}
          onEditDayparting={() => setPicker("dayparting")}
          onEditSchedule={() => setPicker("schedule")}
          onEditBudgetSchedules={() => setPicker("budgetSchedules")}
          onGoToCampaign={onGoToCampaign}
          onSaveBidStrategy={(strategy, capCents) => confirm({
            title: "Change how Meta bids?",
            summary: "Meta re-enters the auction on the new strategy, so your cost per result and how much of the budget it spends both move.",
            relearns: relearnHere,
            run: () => write({ edit: "bid_strategy", bid_strategy: strategy, bid_amount_cents: capCents }),
          })}
        />
        <AudienceSection
          adSet={planAdSetWithSchedules}
          isEditable
          locks={locks}
          onSaveAudience={(payload) => confirm({
            title: audienceTitle(payload, planAdSet),
            summary: audienceSummary(payload, planAdSet),
            relearns: relearnHere,
            run: () => write({ edit: "audience", ...payload }),
          })}
          onEditRegion={() => setPicker("region")}
          onEditInterests={() => setPicker("interests")}
          onEditCustomAudiences={() => setPicker("customAudiences")}
          onEditExcludedAudiences={() => setPicker("excludedAudiences")}
          onEditLanguages={() => setPicker("languages")}
        />
        <DeliverySection
          adSet={planAdSetWithSchedules}
          metaObjective={metaObjective}
          isEditable
          locks={locks}
          onEditPlacements={() => setPicker("placements")}
          onSaveAttribution={metaWontTakeIt}
          onSaveIncremental={metaWontTakeIt}
        />
      </div>

      <AdSetPickers
        picker={picker}
        onClose={() => setPicker(null)}
        index={index}
        adSet={planAdSetWithSchedules}
        planData={planData}
        onApply={applyPicker}
      />
      <SetupBudgetModal
        isOpen={proposedBudget != null}
        onClose={() => setProposedBudget(null)}
        entityType="adset"
        entityId={adSet?.id}
        currentCents={ownBudgetCents}
        proposedCents={proposedBudget}
        isDaily={!adSet?.lifetimeBudget}
        onSaved={() => { setProposedBudget(null); onChanged?.(); }}
      />
      {modal}
    </div>
  );
}

/**
 * Which audience change is being confirmed, in the owner's words.
 *
 * ⚠️ THE SAME CALLBACK CARRIES THREE DIFFERENT CHANGES. AudienceSection sends
 * { advantage, ageMin, ageMax, genders } whether the owner flipped the switch or moved an
 * age, so "advantage is false" does NOT mean "they turned it off" — it means the ad set is
 * in manual mode and they changed something in it. Only a change in the FLAG is a mode
 * switch, which is why both helpers compare against what the ad set already has.
 */
function modeChange(payload, planAdSet) {
  const was = planAdSet?.targeting?.advantage_audience !== false;
  const next = payload.advantage !== false;
  return was === next ? null : next ? "on" : "off";
}

function audienceTitle(payload, planAdSet) {
  const mode = modeChange(payload, planAdSet);
  if (mode) return `Turn Advantage+ audience ${mode}?`;
  return "Change who Meta shows this to?";
}

function audienceSummary(payload, planAdSet) {
  const mode = modeChange(payload, planAdSet);
  if (mode === "off") {
    return "Meta stops looking past your interests and lists, so nobody outside them sees the ad even if Meta thinks they would buy. Your reach gets smaller.";
  }
  if (mode === "on") {
    return "Meta may show the ad to people outside your interests and lists when it thinks they will buy. Your maximum age and gender stop applying, because Advantage+ does not obey them.";
  }
  if (payload.advantage === false) {
    const to = `${payload.ageMin} to ${payload.ageMax >= 65 ? "65+" : payload.ageMax}`;
    return `The ages Meta may show this ad to go from ${ageSummary(planAdSet)} to ${to}.`;
  }
  const to = payload.ageMin > 18 ? `${payload.ageMin} and over` : "no minimum";
  return `The youngest person Meta may show this ad to goes from ${minimumAgeSummary(planAdSet).toLowerCase()} to ${to}.`;
}

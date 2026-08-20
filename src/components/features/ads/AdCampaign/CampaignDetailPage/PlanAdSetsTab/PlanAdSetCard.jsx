"use client";

import { useState } from "react";
import { TrashIcon } from "@heroicons/react/24/outline";
import PlanContextRow from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/PlanContextRow";
import MoreOptionsSection from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/MoreOptionsSection";
import AudienceEditor from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/editors/AudienceEditor";
import RegionEditor from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/editors/RegionEditor";
import AdSetBudgetEditor from "./AdSetBudgetEditor";
import AdSetCustomAudiencesEditor from "./AdSetCustomAudiencesEditor";
import AdSetPlacementsEditor from "./AdSetPlacementsEditor";
import AdSetDetailedTargetingEditor from "./AdSetDetailedTargetingEditor";
import AdSetDestinationEditor from "./AdSetDestinationEditor";
import AdSetDaypartingEditor from "./AdSetDaypartingEditor";
import AdSetLanguagesEditor from "./AdSetLanguagesEditor";
import AdSetAttributionEditor from "./AdSetAttributionEditor";
import OptimizationEventEditor from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/editors/OptimizationEventEditor";
import { buildAdSetAudienceUpdate, buildAdSetBudgetUpdate, buildAdSetCustomAudiencesUpdate, buildAdSetPlacementsUpdate, buildAdSetInterestsUpdate, buildAdSetOptimizationEventUpdate, buildAdSetDaypartingUpdate, buildAdSetLanguagesUpdate, buildAdSetAttributionUpdate, buildAdSetNameUpdate, DAYPART_DAY_LABELS } from "@/lib/ads/plan/adSetEditTransforms";
import { buildAdSetName } from "@/lib/ads/plan/naming";
import { normalizeToBlotObjective } from "@/lib/ads/business/objectiveMapping";
import { InlineNameEditor } from "@/components/ui/InlineNameEditor";
import { customAudiencesSummary } from "@/lib/ads/plan/customAudienceOptions";
import { useMetaPages } from "@/hooks/meta/useMetaPages";
import { labelEvent, optimizationRowLabel } from "@/lib/ads/plan/optimizationEventLabels";
import { attributionLabel } from "@/lib/ads/plan/attributionPresets";

/**
 * One editable ad set in the plan wizard, rendered with the same PlanContextRow
 * grid the Campaign setup uses (label | value | Edit, with a quiet description
 * below) so the two surfaces read consistently. Mirrors Meta's ad-set settings:
 * destination, audience, detailed targeting, custom audiences, region,
 * placements, budget. The website URL is NOT here — it lives on the Ads page.
 *
 * `isEditable` is false once the plan is pushed to Meta: every row drops its
 * Edit affordance and the card becomes a read-only record.
 */
export default function PlanAdSetCard({
  index, adSet, planData, destination, canRemove, isEditable = true,
  onSetDestination, onSave, onRemove,
}) {
  const identity = buildAdSetName(adSet, { planData });
  // ⚠️ THE PLAN HAS TO SAY WHAT THE PUSH WILL ACTUALLY SEND. Automatic placements
  // include WhatsApp Status, and push strips them when the Page has no WhatsApp
  // number — so a row that just says "Advantage+" would be Blot's plan
  // disagreeing with the ad account the moment it lands. `null` = still loading,
  // and it claims nothing until it knows. See services/meta/whatsappPlacement.js.
  const { connectedPageId, whatsappByPageId } = useMetaPages();
  const adsPageId = planData?.identity?.page_id || connectedPageId || null;
  const whatsappReady = whatsappByPageId && adsPageId ? whatsappByPageId[adsPageId] === true : null;
  const isForm = destination === "INSTANT_FORM";
  // Instant Form vs website is a LEADS choice. A SALES / upper-funnel ad set
  // always sends to the website, so the destination row is read-only there —
  // editing it would stamp the LEAD event and break the push.
  const isLeads = normalizeToBlotObjective(planData?.objective) === "LEADS";
  // Meta objective (OUTCOME_SALES / OUTCOME_TRAFFIC…) — the OptimizationEventEditor
  // keys its valid events off this. The conversion event is per ad set in Meta,
  // so it lives on this card. Hidden for LEADS (the event is fixed to Lead).
  const metaObjective = planData?.campaigns?.[0]?.objective || null;
  const showOptEvent = !!metaObjective && metaObjective !== "OUTCOME_LEADS";
  const [openModal, setOpenModal] = useState(null);
  const t = adSet?.targeting || {};

  // Per-ad-set budgets exist only under ABO (ad-set budgets). Under CBO the
  // campaign owns the budget and Meta splits it, so the row stays read-only.
  // Lifetime ABO uses a split, not a daily amount, so we gate on daily too.
  const budgetLevel = planData?.campaigns?.[0]?.budget_level || planData?.budget_level || "campaign";
  const isLifetime = planData?.budget_period === "lifetime" || planData?.budget_period === "total";
  const canEditBudget = budgetLevel === "adset" && !isLifetime;
  const planDailyCents = planData?.daily_budget_cents || (isLifetime ? 0 : planData?.budget_cents) || 0;
  const adSetDaily = adSet?.budget_cents > 0
    ? adSet.budget_cents
    : Math.round(planDailyCents * ((adSet?.budget_split_pct || 0) / 100));

  const edit = (name) => (isEditable ? () => setOpenModal(name) : null);

  // Per-row completion marker (plum check), matching the Campaign brief. Every
  // ad-set setting is Blot-decided at plan-build, so these are complete once the
  // plan exists — budget is the one that can genuinely lack a value (an ABO ad
  // set with no amount and no split), so it gets a real check.
  const budgetComplete =
    budgetLevel !== "adset" || adSet?.budget_cents > 0 || typeof adSet?.budget_split_pct === "number";

  return (
    <div className="rounded-lg border border-slate/15 border-l-2 border-l-plum/30 bg-paper overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-1">
        {/* "Ad set N" is the structural ordinal (fixed); the identity after the
            divider is the editable name (name_override wins in buildAdSetName). */}
        <div className="flex items-center gap-1.5 min-w-0 text-[13px] font-medium">
          <span className="shrink-0 text-slate/50">Ad set {index + 1}</span>
          <span aria-hidden className="shrink-0 text-slate/30">|</span>
          <InlineNameEditor
            value={identity}
            onCommit={(next) => onSave(buildAdSetNameUpdate(planData, index, next))}
            canEdit={isEditable}
            ariaLabel="Rename ad set"
            textClassName="text-ink"
            inputClassName="text-[13px] font-medium text-ink w-48"
          />
        </div>
        {isEditable && canRemove && (
          <button onClick={onRemove} aria-label="Remove ad set" className="p-1 text-slate/50 hover:text-red-500 transition-colors">
            <TrashIcon className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="[&>*]:px-4">
        {/* Essentials — who this ad set reaches, where, and for what. */}
        <PlanContextRow
          label="Destination"
          info={destinationInfo(isLeads)}
          aside={destinationAside(isForm, isLeads)}
          complete={Boolean(destination)}
          onEdit={isLeads ? edit("destination") : null}
        >
          <span className="text-ink">{isForm ? "Instant Form" : "Website"}</span>
        </PlanContextRow>
        {showOptEvent && (
          <PlanContextRow
            label={optimizationRowLabel(metaObjective)}
            info="The conversion Meta optimizes delivery toward. Stepping up the funnel trades signal quality for more volume."
            complete={Boolean(adSet?.optimization_event)}
            onEdit={edit("optimization")}
          >
            <span className="text-ink">{labelEvent(adSet?.optimization_event)}</span>
          </PlanContextRow>
        )}
        <PlanContextRow
          label="Audience"
          info="How Meta finds your buyers. Advantage+ targets from your product and pixel signals; detailed sets age and gender by hand."
          complete
          onEdit={edit("audience")}
        >
          <span className="text-ink">{audienceSummary(adSet)}</span>
        </PlanContextRow>
        <PlanContextRow
          label="Region"
          info="Where this ad set shows ads."
          complete
          onEdit={edit("region")}
        >
          <span className="text-ink">{regionSummary(adSet)}</span>
        </PlanContextRow>
        <PlanContextRow
          label="Budget"
          info="How much this ad set spends per day. Only editable when the budget lives on ad sets (ABO), not the campaign (CBO)."
          complete={budgetComplete}
          onEdit={canEditBudget ? edit("budget") : null}
        >
          <span className="text-ink">{budgetSummary(adSet, budgetLevel)}</span>
        </PlanContextRow>

        {/* Advanced — targeting refinements Blot defaults sensibly (broad + Advantage+). */}
        <MoreOptionsSection>
          <PlanContextRow
            label="Placements"
            info="Where Meta shows this ad set. Advantage+ delivers everywhere and usually performs best; restrict only if you have a reason."
            aside={placementsCaption(adSet, whatsappReady)}
            complete
            onEdit={edit("placements")}
          >
            <span className="text-ink">{placementsSummary(adSet, whatsappReady)}</span>
          </PlanContextRow>
          <PlanContextRow
            label="Detailed targeting"
            info="Narrow this ad set to specific interests. Leave empty to let Meta find the audience from your creative and pixel signal."
            aside={adSet?.targeting_rationale || undefined}
            complete
            onEdit={edit("interests")}
          >
            <span className="text-ink">{interestsSummary(adSet)}</span>
          </PlanContextRow>
          <PlanContextRow
            label="Custom audiences"
            info="Target or exclude your saved customer lists. Target a lookalike to prospect, or exclude past buyers so cold budget isn't wasted."
            aside={customAudiencesCaption(adSet)}
            complete
            onEdit={edit("customAudiences")}
          >
            <span className="text-ink">{customAudiencesSummary(adSet)}</span>
          </PlanContextRow>
          <PlanContextRow
            label="Languages"
            info="Restrict this ad set to people who use specific languages. Leave empty to reach all, which is usually right."
            complete
            onEdit={edit("languages")}
          >
            <span className="text-ink">{languagesSummary(adSet)}</span>
          </PlanContextRow>
          <PlanContextRow
            label="Ad schedule"
            info="Run this ad set only on the days and hours you choose, in the viewer's time zone. Needs a lifetime budget."
            aside={daypartingAside(adSet, isLifetime)}
            complete
            onEdit={edit("dayparting")}
          >
            <span className="text-ink">{daypartingSummary(adSet)}</span>
          </PlanContextRow>
          {metaObjective === "OUTCOME_SALES" && (
            <PlanContextRow
              label="Attribution"
              info="How long after a click or view Meta counts a conversion. This changes reporting, not who sees the ad."
              complete
              onEdit={edit("attribution")}
            >
              <span className="text-ink">{attributionLabel(adSet?.attribution_window)}</span>
            </PlanContextRow>
          )}
        </MoreOptionsSection>
      </div>

      <AdSetDestinationEditor
        isOpen={openModal === "destination"}
        current={destination}
        onClose={() => setOpenModal(null)}
        onSave={(loc) => onSetDestination(loc)}
      />
      <OptimizationEventEditor
        isOpen={openModal === "optimization"}
        onClose={() => setOpenModal(null)}
        objective={metaObjective}
        currentEvent={adSet?.optimization_event}
        onSave={(event) => onSave(buildAdSetOptimizationEventUpdate(planData, index, event))}
      />
      <AudienceEditor
        isOpen={openModal === "audience"}
        onClose={() => setOpenModal(null)}
        advantageOn={t.advantage_audience !== false}
        ageMin={t.age_min}
        ageMax={t.age_max}
        genders={t.genders}
        onSave={(payload) => onSave(buildAdSetAudienceUpdate(planData, index, payload))}
      />
      <AdSetDetailedTargetingEditor
        isOpen={openModal === "interests"}
        adSet={adSet}
        onClose={() => setOpenModal(null)}
        onSave={(interests) => onSave(buildAdSetInterestsUpdate(planData, index, interests))}
      />
      <AdSetCustomAudiencesEditor
        isOpen={openModal === "customAudiences"}
        adSet={adSet}
        onClose={() => setOpenModal(null)}
        onSave={(payload) => onSave(buildAdSetCustomAudiencesUpdate(planData, index, payload))}
      />
      <RegionEditor
        isOpen={openModal === "region"}
        onClose={() => setOpenModal(null)}
        planData={planData}
        adSet={adSet}
        adSetIndex={index}
        onSave={onSave}
      />
      <AdSetPlacementsEditor
        isOpen={openModal === "placements"}
        adSet={adSet}
        onClose={() => setOpenModal(null)}
        onSave={(payload) => onSave(buildAdSetPlacementsUpdate(planData, index, payload))}
      />
      <AdSetBudgetEditor
        isOpen={openModal === "budget"}
        onClose={() => setOpenModal(null)}
        dailyCents={adSetDaily}
        onSave={(cents) => onSave(buildAdSetBudgetUpdate(planData, index, cents))}
      />
      <AdSetDaypartingEditor
        isOpen={openModal === "dayparting"}
        adSet={adSet}
        isLifetime={isLifetime}
        onClose={() => setOpenModal(null)}
        onSave={(window) => onSave(buildAdSetDaypartingUpdate(planData, index, window))}
      />
      <AdSetLanguagesEditor
        isOpen={openModal === "languages"}
        adSet={adSet}
        onClose={() => setOpenModal(null)}
        onSave={(locales) => onSave(buildAdSetLanguagesUpdate(planData, index, locales))}
      />
      <AdSetAttributionEditor
        isOpen={openModal === "attribution"}
        adSet={adSet}
        onClose={() => setOpenModal(null)}
        onSave={(key) => onSave(buildAdSetAttributionUpdate(planData, index, key))}
      />
    </div>
  );
}

// Static help for the ⓘ icon. Objective-aware: Instant Forms only exist under
// the Leads objective, so for Sales / Traffic / upper-funnel we explain the
// destination is the website (rather than imply a form choice that isn't there).
function destinationInfo(isLeads) {
  return isLeads
    ? "Where this ad set's leads land. An Instant Form collects them inside the ad; Website sends people to your site."
    : "Where this ad set sends people. Instant Forms are only available under the Leads objective, so this campaign sends people to your site.";
}

// Contextual note under the value (behind the chevron). For a non-Leads
// campaign the destination is locked to the website — nudge toward the Leads
// objective for anyone who actually wants an in-ad form.
function destinationAside(isForm, isLeads) {
  if (!isLeads) {
    return "Sends people to your site. Switch the objective to Leads to collect them with an in-ad Instant Form instead.";
  }
  return isForm
    ? "Leads fill a form inside the ad. No landing page needed."
    : "Sends people to your site. The link is set on the Ads page.";
}

// Demographics: Advantage+ (Meta auto-targets) or a detailed age/gender range.
function audienceSummary(adSet) {
  const t = adSet?.targeting || {};
  if (t.advantage_audience !== false) return "Advantage+ audience";
  const parts = [];
  const lo = typeof t.age_min === "number" ? t.age_min : 18;
  const hi = typeof t.age_max === "number" ? t.age_max : 65;
  parts.push(`${lo}–${hi >= 65 ? "65+" : hi}`);
  if (Array.isArray(t.genders) && t.genders.length === 1) parts.push(t.genders[0] === 1 ? "men" : "women");
  return parts.join(" · ");
}

// Detailed targeting: named interests, or a deliberate broad call when empty.
function interestsSummary(adSet) {
  const list = adSet?.targeting?.interests;
  if (!Array.isArray(list) || list.length === 0) return "Broad (recommended)";
  if (list.length <= 2) return list.map((i) => i.name).filter(Boolean).join(", ");
  return `${list[0]?.name} + ${list.length - 1} more`;
}

// Deterministic reasoning behind the custom-audience call. Reads the ad set's
// actual state (no decision made here) — explains the default so "None" doesn't
// read as a passive blank.
function customAudiencesCaption(adSet) {
  const t = adSet?.targeting || {};
  const inc = Array.isArray(t.custom_audiences) ? t.custom_audiences.length : 0;
  const exc = Array.isArray(t.excluded_custom_audiences) ? t.excluded_custom_audiences.length : 0;
  if (inc && exc) return "Targeting a lookalike to find similar buyers, and excluding past customers so cold budget isn't wasted on them.";
  if (exc) return "Excluding past customers so cold budget isn't spent on people who already bought.";
  if (inc) return "Targeting the saved audiences you picked.";
  return "No customer list connected yet, so there's nothing to retarget or exclude.";
}

// Geo: radius, specific states, or countries.
function regionSummary(adSet) {
  const t = adSet?.targeting || {};
  if (t.custom_locations?.length) return "Near your location";
  if (t.regions?.length) return `${t.regions.length} region${t.regions.length === 1 ? "" : "s"}`;
  const countries = t.countries?.length ? t.countries : ["US"];
  return countries.join(", ");
}

// Deterministic reasoning behind the placements call. Advantage+ is the fixed
// right default at nearly every budget; manual only when the user restricted it.
function placementsCaption(adSet, whatsappReady = null) {
  const p = adSet?.targeting?.publisher_platforms;
  if (!Array.isArray(p) || !p.length) {
    // ⚠️ Only when we KNOW there is no number. `null` is "still loading", and
    // telling someone to connect a WhatsApp number they already have is worse
    // than saying nothing.
    if (whatsappReady === false) {
      return "Meta has no way to run Advantage+ placements minus one, and WhatsApp Status is in that set — "
        + "an ad there needs a WhatsApp number on your Page, which yours doesn't have. So Blot names the rest "
        + "instead: 30 of the 31 placements, Meta still choosing between them. Connect a number to your Page "
        + "and this goes back to Advantage+.";
    }
    return "Advantage+ placements so Meta delivers wherever it converts, which beats hand-picking.";
  }
  const narrowed = p.some((x) => Array.isArray(adSet?.targeting?.[`${x}_positions`]) && adSet.targeting[`${x}_positions`].length);
  return narrowed
    ? "Delivering only on the platforms and positions you picked."
    : "Delivering only on the platforms you picked.";
}

// Placements: Advantage+ (Meta delivers everywhere) or a manual platform list.
// A "+ positions" tag flags any ad set narrowed below its full position set.
function placementsSummary(adSet, whatsappReady = null) {
  const p = adSet?.targeting?.publisher_platforms;
  if (!Array.isArray(p) || p.length === 0) {
    // ⚠️ "Advantage+, without WhatsApp" IS NOT A THING. Advantage+ placements is
    // all-or-nothing: name any platform and Meta calls the ad set Manual, which
    // is what Ads Manager will show. Inventing a hybrid label here would put the
    // brief back in disagreement with the ad account, which is the whole reason
    // this row learned about WhatsApp in the first place.
    return whatsappReady === false ? "Manual" : "Advantage+";
  }
  const names = {
    facebook: "Facebook", instagram: "Instagram", audience_network: "Audience Network",
    messenger: "Messenger", threads: "Threads", whatsapp: "WhatsApp",
  };
  const base = p.map((x) => names[x] || x).join(", ");
  const narrowed = p.some((x) => Array.isArray(adSet?.targeting?.[`${x}_positions`]) && adSet.targeting[`${x}_positions`].length);
  return narrowed ? `${base} · select positions` : base;
}

// Languages: all languages (default) or the restricted list.
function languagesSummary(adSet) {
  const list = adSet?.targeting?.locales;
  if (!Array.isArray(list) || list.length === 0) return "All languages";
  const names = list.map((l) => l?.name).filter(Boolean);
  if (names.length <= 2) return names.join(", ");
  return `${names[0]} + ${names.length - 1} more`;
}

// Ad schedule: "Runs all the time" (default) or a day + hour window.
function daypartingSummary(adSet) {
  const dp = adSet?.dayparting;
  if (!dp || !Array.isArray(dp.days) || !dp.days.length) return "Runs all the time";
  return `${daysLabel(dp.days)}, ${hourLabel(dp.start_hour)}–${hourLabel(dp.end_hour)}`;
}

function daypartingAside(adSet, isLifetime) {
  if (adSet?.dayparting?.days?.length) return "Runs only on the days and hours you picked, in the viewer's time zone.";
  if (!isLifetime) return "Runs all day. Scheduling specific hours needs a lifetime budget.";
  return undefined;
}

function daysLabel(days) {
  const sorted = [...days].sort((a, b) => a - b);
  if (sorted.join() === "1,2,3,4,5") return "Mon–Fri";
  if (sorted.join() === "0,6") return "Weekends";
  if (sorted.length === 7) return "Every day";
  return sorted.map((d) => DAYPART_DAY_LABELS[d]).join(", ");
}

function hourLabel(h) {
  if (h === 0 || h === 24) return "12am";
  if (h === 12) return "12pm";
  return h < 12 ? `${h}am` : `${h - 12}pm`;
}

function budgetSummary(adSet, budgetLevel) {
  // CBO: the campaign owns the budget and Meta distributes it.
  if (budgetLevel !== "adset") return "Controlled by campaign";
  if (typeof adSet?.budget_cents === "number" && adSet.budget_cents > 0) {
    return `$${(adSet.budget_cents / 100).toFixed(2)}/day`;
  }
  if (typeof adSet?.budget_split_pct === "number") return `${adSet.budget_split_pct}% of budget`;
  return "Shared with campaign";
}

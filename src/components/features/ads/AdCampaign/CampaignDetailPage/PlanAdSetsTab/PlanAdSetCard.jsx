"use client";

import { useState } from "react";
import { TrashIcon, PencilSquareIcon } from "@heroicons/react/24/outline";
import AudienceEditor from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/editors/AudienceEditor";
import RegionEditor from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/editors/RegionEditor";
import AdSetBudgetEditor from "./AdSetBudgetEditor";
import AdSetCustomAudiencesEditor from "./AdSetCustomAudiencesEditor";
import AdSetPlacementsEditor from "./AdSetPlacementsEditor";
import AdSetDetailedTargetingEditor from "./AdSetDetailedTargetingEditor";
import { buildAdSetAudienceUpdate, buildAdSetBudgetUpdate, buildAdSetCustomAudiencesUpdate, buildAdSetPlacementsUpdate, buildAdSetInterestsUpdate } from "@/lib/ads/plan/adSetEditTransforms";
import { customAudiencesSummary } from "@/lib/ads/plan/customAudienceOptions";

/**
 * One editable ad set in the plan wizard. Mirrors Meta's ad-set settings so the
 * brief reads like Ads Manager: destination (conversion location), audience
 * (Advantage+ or age/gender), region (geo), and budget. Two cards in one
 * campaign can differ — one Instant Form + US-wide, one website + a single
 * state. Audience + Region open the same editors the campaign brief used, scoped
 * to THIS ad set. Budget stays read-only (its editor is the follow-up).
 */
export default function PlanAdSetCard({
  index, adSet, planData, destination, canRemove,
  onSetDestination, onSetLandingUrl, onSave, onRemove,
}) {
  const name = adSet?.name || adSet?.role || `Ad set ${index + 1}`;
  const isForm = destination === "INSTANT_FORM";
  const [url, setUrl] = useState(adSet?.landing_url || "");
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

  return (
    <div className="rounded-lg border border-slate/20 bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] font-medium text-ink truncate">{name}</span>
        {canRemove && (
          <button onClick={onRemove} aria-label="Remove ad set" className="p-1 text-slate/50 hover:text-red-500 transition-colors">
            <TrashIcon className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="mt-3">
        <span className="block text-[11px] text-slate/60 mb-1.5">Where leads land</span>
        <div className="inline-flex rounded-md border border-slate/25 p-0.5 gap-0.5">
          <Toggle active={isForm} onClick={() => onSetDestination("INSTANT_FORM")}>Instant Form</Toggle>
          <Toggle active={!isForm} onClick={() => onSetDestination("WEBSITE", url || null)}>Website</Toggle>
        </div>
      </div>

      {isForm ? (
        <p className="text-[11px] text-slate/60 mt-2 leading-snug">
          Leads fill a form inside the ad — no landing page. Uses the campaign form for now.
        </p>
      ) : (
        <div className="mt-2">
          <label className="block text-[11px] text-slate/60 mb-1">Landing URL</label>
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onBlur={() => onSetLandingUrl(url)}
            placeholder="https://yoursite.com/offer"
            className="w-full text-[12px] px-3 py-2 rounded-md border border-slate/25 bg-paper text-ink focus:outline-none focus:ring-2 focus:ring-plum/30"
          />
          <p className="text-[11px] text-slate/60 mt-1">Needs your Meta pixel to track leads.</p>
        </div>
      )}

      <div className="mt-3 border-t border-slate/12 pt-3 space-y-2">
        <EditableRow label="Audience" value={audienceSummary(adSet)} onEdit={() => setOpenModal("audience")} />
        <EditableRow label="Detailed targeting" value={interestsSummary(adSet)} onEdit={() => setOpenModal("interests")} />
        <EditableRow label="Custom audiences" value={customAudiencesSummary(adSet)} onEdit={() => setOpenModal("customAudiences")} />
        <EditableRow label="Region" value={regionSummary(adSet)} onEdit={() => setOpenModal("region")} />
        <EditableRow label="Placements" value={placementsSummary(adSet)} onEdit={() => setOpenModal("placements")} />
        {canEditBudget ? (
          <EditableRow label="Budget" value={budgetSummary(adSet, budgetLevel)} onEdit={() => setOpenModal("budget")} />
        ) : (
          <div className="flex items-center justify-between text-[12px]">
            <span className="text-slate/60">Budget</span>
            <span className="text-ink">{budgetSummary(adSet, budgetLevel)}</span>
          </div>
        )}
      </div>

      {adSet?.targeting_rationale && (
        <p className="mt-2.5 text-[11px] text-slate/70 leading-snug">
          <span className="text-slate/50">Blot&rsquo;s call:</span> {adSet.targeting_rationale}
        </p>
      )}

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
    </div>
  );
}

function Toggle({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-[12px] px-2.5 py-1 rounded transition-colors ${
        active ? "bg-plum text-cream" : "text-slate hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

function EditableRow({ label, value, onEdit }) {
  return (
    <div className="flex items-center justify-between gap-3 text-[12px]">
      <span className="text-slate/60 shrink-0">{label}</span>
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-ink truncate">{value}</span>
        <button
          type="button"
          onClick={onEdit}
          className="shrink-0 inline-flex items-center gap-1 text-[11px] text-plum hover:text-plum/80 transition-colors"
        >
          <PencilSquareIcon className="w-3.5 h-3.5" /> Edit
        </button>
      </div>
    </div>
  );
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

// Geo: radius, specific states, or countries.
function regionSummary(adSet) {
  const t = adSet?.targeting || {};
  if (t.custom_locations?.length) return "Near your location";
  if (t.regions?.length) return `${t.regions.length} region${t.regions.length === 1 ? "" : "s"}`;
  const countries = t.countries?.length ? t.countries : ["US"];
  return countries.join(", ");
}

// Detailed targeting: named interests, or a deliberate broad call when empty.
// Empty is Blot's decision (broad + Advantage+), not a passive blank — so it
// reads "Broad (recommended)", with the reasoning surfaced separately below.
function interestsSummary(adSet) {
  const list = adSet?.targeting?.interests;
  if (!Array.isArray(list) || list.length === 0) return "Broad (recommended)";
  if (list.length <= 2) return list.map((i) => i.name).filter(Boolean).join(", ");
  return `${list[0]?.name} + ${list.length - 1} more`;
}

// Placements: Advantage+ (Meta delivers everywhere) or a manual platform list.
function placementsSummary(adSet) {
  const p = adSet?.targeting?.publisher_platforms;
  if (!Array.isArray(p) || p.length === 0) return "Advantage+";
  const names = { facebook: "Facebook", instagram: "Instagram", audience_network: "Audience Network", messenger: "Messenger" };
  return p.map((x) => names[x] || x).join(", ");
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

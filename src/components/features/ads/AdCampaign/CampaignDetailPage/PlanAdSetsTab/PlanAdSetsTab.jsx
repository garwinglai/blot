"use client";

import { useState } from "react";
import { PlusIcon } from "@heroicons/react/24/outline";
import { useCampaignPlan } from "@/hooks/campaign";
import { useCohortDraft } from "@/hooks/cohort/useCohortDraft";
import { getAdSets, getAdSetDestination } from "@/lib/ads/plan/adSetAccessors";
import { classifyCreativeImpact } from "@/lib/ads/plan/classifyCreativeImpact";
import {
  buildAdSetDestinationUpdate, buildAddAdSet, buildRemoveAdSet,
} from "@/lib/ads/plan/adSetEditTransforms";
import PlanAdSetCard from "./PlanAdSetCard";
import RegenConsentBanner from "./RegenConsentBanner";

/**
 * Ad sets step of the plan wizard (Brief -> Ad sets -> Creatives -> Review).
 *
 * Distinct from the post-launch AdSetsTab (live Meta analytics). This is the
 * PLAN surface where the user controls each ad set's destination — Meta puts the
 * conversion location on the ad set, so one campaign can mix an Instant Form ad
 * set with a website ad set. Edits PATCH the plan (deep-merge overwrites the
 * ad-set array wholesale) and revalidate.
 *
 * Changing a destination is a "content" edit (the CTA + framing shift), so when
 * creatives already exist we classify the blast radius and surface a regenerate-
 * consent banner — never silently re-burn credits or ship stale ads. onRegenerate
 * (from the parent) resets + rebuilds. See BLOT-AD-SETS-PAGE-PLAN.md.
 */
export default function PlanAdSetsTab({ campaign, onRegenerate = null }) {
  const { plan, mutate } = useCampaignPlan(campaign?.id);
  const { draft } = useCohortDraft(campaign?.id ? plan?.id : null);
  const [pendingRegen, setPendingRegen] = useState(null);
  const [regenBusy, setRegenBusy] = useState(false);

  if (!plan?.id) {
    return <p className="text-[13px] text-slate/60 p-6">Loading ad sets…</p>;
  }

  const planData = plan.plan_data || {};
  const adSets = getAdSets(planData);
  const hasCreatives = (draft?.creatives?.length || 0) > 0;
  // Once pushed to Meta the plan is a read-only record — every ad-set edit,
  // add, and remove is hidden. Matches the Campaign brief's isEditable gate.
  const isEditable = plan.status !== "pushed";

  async function updatePlan(partial) {
    if (!partial || Object.keys(partial).length === 0) return;
    await fetch(`/api/plans/${plan.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan_data: partial }),
    });
    await mutate();
  }

  // Apply an edit, then decide whether the creatives are now stale. Only prompt
  // when the edit actually invalidates content AND ads already exist.
  async function editWithImpact(partial, field) {
    await updatePlan(partial);
    const impact = classifyCreativeImpact({ field });
    if (impact.prompt && hasCreatives && onRegenerate) setPendingRegen({ reason: impact.reason });
  }

  async function handleRegenerate() {
    if (!onRegenerate) return;
    setRegenBusy(true);
    try {
      await onRegenerate();
      setPendingRegen(null);
    } finally {
      setRegenBusy(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-4">
      <div>
        <h3 className="text-[15px] font-semibold text-ink">Ad sets</h3>
        <p className="text-[12px] text-slate/70 mt-0.5">
          Each ad set controls who sees the ads and where leads land. One can use an Instant Form while another sends people to your site.
        </p>
      </div>

      {pendingRegen && (
        <RegenConsentBanner
          reason={pendingRegen.reason}
          busy={regenBusy}
          onKeep={() => setPendingRegen(null)}
          onRegenerate={handleRegenerate}
        />
      )}

      {adSets.length === 0 ? (
        <p className="text-[13px] text-slate/70">
          No ad sets yet. They&apos;re built with your plan — finish the brief and they&apos;ll appear here.
        </p>
      ) : (
        <div className="space-y-3">
          {adSets.map((adSet, i) => (
            <PlanAdSetCard
              key={adSet.id ?? i}
              index={i}
              adSet={adSet}
              planData={planData}
              destination={getAdSetDestination(planData, adSet)}
              canRemove={adSets.length > 1}
              isEditable={isEditable}
              onSetDestination={(loc) => editWithImpact(buildAdSetDestinationUpdate(planData, i, loc), "destination")}
              onSave={updatePlan}
              onRemove={() => updatePlan(buildRemoveAdSet(planData, i))}
            />
          ))}
        </div>
      )}

      {isEditable && (
        <button
          type="button"
          onClick={() => updatePlan(buildAddAdSet(planData))}
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-plum hover:text-plum/80 transition-colors"
        >
          <PlusIcon className="w-4 h-4" /> Add an ad set
        </button>
      )}
    </div>
  );
}

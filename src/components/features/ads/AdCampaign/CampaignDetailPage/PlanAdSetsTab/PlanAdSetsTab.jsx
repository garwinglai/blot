"use client";

import { PlusIcon } from "@heroicons/react/24/outline";
import { useCampaignPlan } from "@/hooks/campaign";
import { getAdSets, getAdSetDestination } from "@/lib/ads/plan/adSetAccessors";
import {
  buildAdSetDestinationUpdate, buildAdSetLandingUrlUpdate, buildAddAdSet, buildRemoveAdSet,
} from "@/lib/ads/plan/adSetEditTransforms";
import PlanAdSetCard from "./PlanAdSetCard";

/**
 * Ad sets step of the plan wizard (Brief -> Ad sets -> Creatives -> Review).
 *
 * Distinct from the post-launch AdSetsTab (live Meta analytics). This is the
 * PLAN surface where the user controls each ad set's destination — Meta puts the
 * conversion location on the ad set, so one campaign can mix an Instant Form ad
 * set with a website ad set. Edits PATCH the plan (deep-merge overwrites the
 * ad-set array wholesale) and revalidate. See BLOT-AD-SETS-PAGE-PLAN.md.
 */
export default function PlanAdSetsTab({ campaign }) {
  const { plan, mutate } = useCampaignPlan(campaign?.id);

  if (!plan?.id) {
    return <p className="text-[13px] text-slate/60 p-6">Loading ad sets…</p>;
  }

  const planData = plan.plan_data || {};
  const adSets = getAdSets(planData);

  async function updatePlan(partial) {
    if (!partial || Object.keys(partial).length === 0) return;
    await fetch(`/api/plans/${plan.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan_data: partial }),
    });
    await mutate();
  }

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-4">
      <div>
        <h3 className="text-[15px] font-semibold text-ink">Ad sets</h3>
        <p className="text-[12px] text-slate/70 mt-0.5">
          Each ad set controls who sees the ads and where leads land. One can use an Instant Form while another sends people to your site.
        </p>
      </div>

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
              destination={getAdSetDestination(planData, adSet)}
              canRemove={adSets.length > 1}
              onSetDestination={(loc, url) => updatePlan(buildAdSetDestinationUpdate(planData, i, loc, url))}
              onSetLandingUrl={(url) => updatePlan(buildAdSetLandingUrlUpdate(planData, i, url))}
              onRemove={() => updatePlan(buildRemoveAdSet(planData, i))}
            />
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={() => updatePlan(buildAddAdSet(planData))}
        className="inline-flex items-center gap-1.5 text-[12px] font-medium text-plum hover:text-plum/80 transition-colors"
      >
        <PlusIcon className="w-4 h-4" /> Add an ad set
      </button>
    </div>
  );
}

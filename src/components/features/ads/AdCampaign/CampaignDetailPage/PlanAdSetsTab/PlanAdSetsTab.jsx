"use client";

import { useCampaignPlan } from "@/hooks/campaign";
import { getAdSets, getAdSetDestination } from "@/lib/ads/plan/adSetAccessors";
import PlanAdSetCard from "./PlanAdSetCard";

/**
 * Ad sets step of the plan wizard (Brief -> Ad sets -> Creatives -> Review).
 *
 * Distinct from the post-launch AdSetsTab (that one shows live Meta analytics).
 * This is the PLAN surface: one card per ad set, headlined by its destination,
 * because Meta puts the conversion location on the ad set — so one campaign can
 * mix an Instant Form ad set with a website ad set. Read display for now; the
 * full editable surface (add/split, audience, bid, placements) is the next
 * slice. See BLOT-AD-SETS-PAGE-PLAN.md.
 */
export default function PlanAdSetsTab({ campaign }) {
  const { plan } = useCampaignPlan(campaign?.id);

  if (!plan?.id) {
    return <p className="text-[13px] text-slate/60 p-6">Loading ad sets…</p>;
  }

  const planData = plan.plan_data || {};
  const adSets = getAdSets(planData);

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
            />
          ))}
        </div>
      )}
    </div>
  );
}

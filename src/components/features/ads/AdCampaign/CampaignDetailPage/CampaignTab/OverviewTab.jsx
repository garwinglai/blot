"use client";

import { mutate as swrMutate } from "swr";
import { useMarkViewed } from "@/hooks";
import { useCampaignPlan } from "@/hooks/campaign";
import { useOverviewSynthesis } from "@/hooks/campaign/useOverviewSynthesis";
import {
  OverviewHeadline,
  EditorialSection,
  RecommendationsTable,
  EmptyState,
} from "./Editorial";
import CampaignHistoryLog from "../CampaignHistoryLog";

/**
 * Editorial Overview tab — reads back the campaign in Blot's voice.
 *
 * Three states:
 *   1. No plan yet (Path B, never analyzed) → full-page Analyze CTA
 *   2. Plan exists, synthesis loading → skeletons
 *   3. Plan exists, synthesis loaded → editorial sections
 *
 * The Campaign tab keeps raw data + settings; this surface answers
 * "what should I care about right now."
 */
export default function OverviewTab({ campaign, actions = [], onActionStatusChange }) {
  const { plan, isLoading: isPlanLoading, analyze, isAnalyzing, analyzeError } = useCampaignPlan(campaign.id);
  const synthesis = useOverviewSynthesis(plan ? campaign.id : null);

  // Stamp last_viewed_at so the Since-You-Last-Checked detector knows the
  // delta window. Debounced 30s by sessionStorage.
  useMarkViewed(campaign.id);

  // Wait for the plan fetch to settle before deciding which surface to show.
  // Otherwise EmptyState flashes for the SWR round-trip even when a plan exists.
  if (isPlanLoading) {
    return <div className="max-w-2xl mx-auto h-32" aria-busy="true" />;
  }

  // Path B before first analyze — render the CTA and bail.
  if (!plan) {
    const handleAnalyze = () => {
      swrMutate("getting-started", async (current) => {
        await fetch("/api/getting-started", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ campaign_analyzed: true }),
        }).catch(() => {});
        return current
          ? { ...current, items: { ...current.items, campaign_analyzed: true } }
          : current;
      }, { revalidate: false });
      analyze();
    };
    return <EmptyState onAnalyze={handleAnalyze} error={analyzeError} isAnalyzing={isAnalyzing} />;
  }

  return (
    <div className="max-w-2xl mx-auto pb-12">
      <OverviewHeadline
        headline={synthesis.headline}
        isLoading={synthesis.isLoading}
      />

      {synthesis.whatBlotIsHolding && (
        <p className="-mt-6 mb-10 text-[13px] text-slate/70 leading-relaxed italic">
          {synthesis.whatBlotIsHolding}
        </p>
      )}

      <EditorialSection
        title="Since you last checked"
        bullets={synthesis.sinceYouChecked}
        isLoading={synthesis.isLoading}
        skeletonRows={3}
      />

      <EditorialSection
        title="Things to watch"
        bullets={synthesis.thingsToWatch}
        isLoading={synthesis.isLoading}
        skeletonRows={2}
      />

      <EditorialSection
        title="Wins"
        bullets={synthesis.wins}
        isLoading={synthesis.isLoading}
        skeletonRows={2}
      />

      <RecommendationsTable
        actions={actions}
        onStatusChange={onActionStatusChange}
      />

      <section className="mt-10">
        <h2 className="text-[15px] font-semibold text-ink mb-3">
          History
        </h2>
        <CampaignHistoryLog campaignId={campaign.id} />
      </section>
    </div>
  );
}

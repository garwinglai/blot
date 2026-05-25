"use client";

import { useCampaignPlan } from "@/hooks/campaign";
import { useBrandKit } from "@/hooks/brand";
import { useProducts } from "@/hooks/products";
import { useCohortDraft } from "@/hooks/cohort/useCohortDraft";
import { getIndustryByLabel } from "@/playbooks/industriesMeta";
import { getPhaseState, PHASE_STATUSES } from "@/lib/ai/agents/blot/creativePhase/phaseState";
import CreativeHeroState from "./CreativeHeroState";
import CreativeStagedView from "./CreativeStagedView";
import CreativeGeneratingState from "./CreativeGeneratingState";

/**
 * Creatives step (post-approve, pre-launch).
 *
 * Chat-driven editor (Phase B2+). The user works in chat with Blot; the
 * tab is a mirror of the underlying cohort_drafts.
 *
 *   - Screen 1 (CreativeHeroState): cohort_drafts empty — directs user into
 *     chat as the sole work surface
 *   - Screen 2/3 (CreativeStagedView): cohort has rows — 2-col layout
 *     (angle nav + preview with label pointers). Same shell renders
 *     empty/in-progress/complete states; the preview swaps placeholders
 *     for real values and the label pointers flip to green checks as
 *     fields fill.
 *
 * Source of truth stays creative_cohort_drafts. The bridge to
 * creative_experiments + generated_ads (for Meta push) happens at
 * approve-creatives in Phase C.
 */
export default function CreativesTab({ campaign }) {
  const { plan } = useCampaignPlan(campaign?.id);
  const { brandKit } = useBrandKit();
  const { products } = useProducts();
  const { draft: cohortDraft, isLoading: cohortLoading } = useCohortDraft(plan?.id);

  if (!plan?.id) {
    return <p className="text-[13px] text-slate/60 p-6">Loading creatives…</p>;
  }

  // Wait for the initial cohort fetch to settle so we don't flash the hero
  // for a user who already has work in progress.
  if (cohortLoading) {
    return <div className="h-full" />;
  }

  const phaseState = getPhaseState(cohortDraft?.locked_state);
  const cohortRowCount = cohortDraft?.creatives?.length || 0;

  // Generating state takes priority — runBatch is mid-loop, the form would
  // show partial state. Show real progress instead.
  if (phaseState.status === PHASE_STATUSES.GENERATING) {
    return (
      <div className="h-full min-h-0">
        <CreativeGeneratingState progress={phaseState.generation_progress} />
      </div>
    );
  }

  if (cohortRowCount === 0) {
    return (
      <div className="h-full min-h-0">
        <CreativeHeroState plan={plan} />
      </div>
    );
  }

  const industryId = getIndustryByLabel(brandKit?.industry)?.id || null;
  const brandForPreview = {
    industry: industryId,
    business_name: brandKit?.business_name || brandKit?.brand_name || null,
    avatar_url: brandKit?.logo_url || null,
    domain: brandKit?.domain || null,
  };

  const productsForPreview = (products || []).map((p) => ({
    id: p.id,
    name: p.title || p.name,
    type: p.product_type || "physical_product",
  }));

  return (
    <div className="h-full min-h-0">
      <CreativeStagedView
        draft={cohortDraft}
        brand={brandForPreview}
        products={productsForPreview}
        planId={plan.id}
      />
    </div>
  );
}

"use client";

import { createPortal } from "react-dom";
import { useHeaderActionSlot } from "../headerActionSlot";
import { useCampaignPlan } from "@/hooks/campaign";
import { useBrandKit } from "@/hooks/brand";
import { useProducts } from "@/hooks/products";
import { useCohortDraft } from "@/hooks/cohort/useCohortDraft";
import { getIndustryByLabel } from "@/playbooks/industriesMeta";
import { getPhaseState, PHASE_STATUSES } from "@/lib/ai/agents/blot/creativePhase/phaseState";
import { getPlanLandingUrl, getPlanLeadDestination } from "@/lib/ads/plan/planAccessors";
import { getAdSets } from "@/lib/ads/plan/adSetAccessors";
import { adSetNavLabel } from "@/lib/ads/plan/naming";
import { makeBlankCreative } from "@/lib/ads/cohortDraft/cohortDraftShape";
import CreativeHeroState from "./CreativeHeroState";
import CreativeStagedView from "./CreativeStagedView";
import CreativeGeneratingState from "./CreativeGeneratingState";
import AddAdButton from "./AddAdButton";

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
  const { plan, mutate: mutatePlan } = useCampaignPlan(campaign?.id);
  const { brandKit } = useBrandKit();
  const { products } = useProducts();
  const { draft: cohortDraft, isLoading: cohortLoading, saveDraft } = useCohortDraft(plan?.id);
  // "Add ad" renders in the campaign header (page-title row) via this slot, so
  // it doesn't eat a content row. Hook must run before the early returns below.
  const headerActionEl = useHeaderActionSlot();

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
  const isGenerating = phaseState.status === PHASE_STATUSES.GENERATING;
  // Once pushed to Meta the ads are a read-only record — the whole editor
  // (copy, asset, CTA, lead form, regenerate) locks. Edits here wouldn't sync
  // to the live Meta ad anyway, so showing them editable would mislead.
  const readOnly = plan.status === "pushed";

  // Pre-seed window: runBatch just kicked off but hasn't written the first
  // row yet. Show the generic generating state for the few seconds before
  // rows appear. Once rows exist (even partial), flip to the staged view
  // so each ad streams into the nav as it completes.
  if (isGenerating && cohortRowCount === 0) {
    return (
      <div className="h-full min-h-0 @container/creative">
        <CreativeGeneratingState progress={phaseState.generation_progress} />
      </div>
    );
  }

  if (cohortRowCount === 0) {
    return (
      <div className="h-full min-h-0 @container/creative">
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

  // Plan-level fallback landing URL. Per-ad overrides live on each
  // creative.landing_url; Meta push reads the per-ad value first and falls
  // back to this. Single canonical resolution via planAccessors.
  const planLandingUrl = getPlanLandingUrl(plan?.plan_data, products);

  // Lead destination is campaign-wide (set in the brief's Campaign setup). For
  // an Instant Form campaign every ad captures leads in-ad, so the per-ad
  // "Landing URL" field shows the attached form instead of a URL. Non-leads /
  // website plans → null → the field stays a URL input.
  const isLeads =
    plan?.plan_data?.objective === "OUTCOME_LEADS" || plan?.plan_data?.objective === "LEADS";
  const leadDestination = isLeads ? getPlanLeadDestination(plan?.plan_data) : null;
  const leadFormName = plan?.plan_data?.lead_form_name || null;
  const leadFormSpec = plan?.plan_data?.lead_form_spec || null;

  const adSetNames = getAdSets(plan.plan_data).map((a, i) => adSetNavLabel(a, i, { planData: plan.plan_data }));

  // Manually add an ad to a chosen ad set — appends an empty box (with its
  // ad_set_index) so it lands under that set's section, ready to build. Focus
  // it first so the mutate-triggered re-render opens the new box in the editor.
  async function handleAddAd(adSetIndex) {
    const creatives = cohortDraft?.creatives || [];
    const nextIndex = creatives.reduce((m, c) => Math.max(m, c.ad_index ?? -1), -1) + 1;
    const blank = makeBlankCreative({
      ad_index: nextIndex,
      ad_set_index: adSetIndex,
      landing_url: planLandingUrl,
    });
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("ad", String(nextIndex));
      window.history.replaceState(null, "", url.toString());
    }
    await saveDraft([...creatives, blank], cohortDraft?.locked_state || {});
  }

  // Remove an ad from the draft — drops the row and re-saves via the same PUT
  // path. locked_state is passed through untouched so the phase status (and any
  // other ad's locks) survive; the removed ad's index is never reused (new ads
  // take max+1). CreativeStagedView's URL-snap effect re-points ?ad= when the
  // focused ad disappears, so no navigation handling is needed here.
  async function handleDeleteAd(adIndex) {
    const creatives = cohortDraft?.creatives || [];
    const next = creatives.filter((c) => c.ad_index !== adIndex);
    await saveDraft(next, cohortDraft?.locked_state || {});
  }

  return (
    <div className="h-full min-h-0 flex flex-col @container/creative">
      {/* "Add ad" lives in the campaign header (page-title row) via the header
          action slot — see headerActionSlot.js — so it stays out of the content
          and the same header button reads "Add an ad set" on the Ad sets step. */}
      {!readOnly && !isGenerating && headerActionEl && createPortal(
        <AddAdButton adSetNames={adSetNames} onAdd={handleAddAd} />,
        headerActionEl,
      )}
      <div className="flex-1 min-h-0">
        <CreativeStagedView
          draft={cohortDraft}
          brand={brandForPreview}
          products={productsForPreview}
          planId={plan.id}
          planData={plan.plan_data}
          planLandingUrl={planLandingUrl}
          leadDestination={leadDestination}
          leadFormName={leadFormName}
          leadFormSpec={leadFormSpec}
          onLeadFormSaved={mutatePlan}
          onDeleteAd={handleDeleteAd}
          generationProgress={isGenerating ? phaseState.generation_progress : null}
          readOnly={readOnly}
        />
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { useHeaderActionSlot } from "../headerActionSlot";
import { useCampaignPlan } from "@/hooks/campaign";
import { useBrandKit } from "@/hooks/brand";
import { useProducts } from "@/hooks/products";
import { useCohortDraft } from "@/hooks/cohort/useCohortDraft";
import { getIndustryByLabel } from "@/playbooks/industriesMeta";
import { getPhaseState, PHASE_STATUSES } from "@/lib/ai/agents/blot/creativePhase/phaseState";
import { getPlanLandingUrl, getPlanLeadDestination, getPlanAdAccountId, getPlanInstagramMode } from "@/lib/ads/plan/planAccessors";
import { useMetaPages } from "@/hooks/meta/useMetaPages";
import { getAdSets } from "@/lib/ads/plan/adSetAccessors";
import { adSetNavLabel } from "@/lib/ads/plan/naming";
import CreativeHeroState from "./CreativeHeroState";
import CreativeStagedView from "./CreativeStagedView";
import CreativeGeneratingState from "./CreativeGeneratingState";
import AddAdButton from "./AddAdButton";

/**
 * Creatives step (post-approve, pre-launch).
 *
 * Chat-driven editor. The user works in chat with Blot; the tab is a mirror of
 * the underlying cohort_drafts.
 *
 *   - CreativeHeroState: cohort_drafts empty, directs the user into chat
 *   - CreativeStagedView: cohort has rows, 2-col layout (ad nav + preview).
 *     The same shell renders empty, in-progress, and complete states.
 *
 * Source of truth is creative_cohort_drafts. The bridge to
 * creative_experiments + generated_ads (for Meta) runs at push.
 */
export default function CreativesTab({ campaign, hideNav = false }) {
  const { plan, mutate: mutatePlan } = useCampaignPlan(campaign?.id);
  const { brandKit } = useBrandKit();
  const { products } = useProducts();
  const { draft: cohortDraft, isLoading: cohortLoading, addAd } = useCohortDraft(plan?.id);
  // The Page these ads post as, for the preview's header. Scoped to the
  // campaign's own ad account so it resolves the Page the launch will use.
  const { profile: pageProfile } = useMetaPages({
    pageId: plan?.plan_data?.identity?.page_id || null,
    adAccountId: getPlanAdAccountId(plan?.plan_data),
  });
  // "Add ad" renders in the campaign header (page-title row) via this slot, so
  // it doesn't eat a content row.
  const headerActionEl = useHeaderActionSlot();
  // Hooks must all run before the early returns below.
  const [addingAd, setAddingAd] = useState(false);
  const [addError, setAddError] = useState(null);

  if (!plan?.id) {
    return <p className="text-[13px] text-slate p-6">Loading creatives…</p>;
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

  // Pre-seed window: generation has started but hasn't written the first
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
  /**
   * ⚠️ THE ADVERTISER IS THE PAGE, NOT THE BRAND KIT. Meta draws the Facebook
   * Page's name and profile picture in the ad header. This drew the brand kit's
   * business name and logo — whatever the owner typed at onboarding — so a brand
   * kit reading "Nomo Haus" over a Page called "NomoHaus Official", or a logo
   * that is not the Page's picture, made the one surface built to show an owner
   * their ad show an advertiser that would never appear on it.
   *
   * The brand kit stays as the fallback: a draft with no Page pinned yet still
   * has to render, and its own name beats "Your Brand".
   */
  const brandForPreview = {
    industry: industryId,
    business_name: pageProfile?.name || brandKit?.business_name || brandKit?.brand_name || null,
    avatar_url: pageProfile?.picture_url || brandKit?.logo_url || null,
    domain: brandKit?.domain || null,
    // Instagram shows the linked account's handle and picture, not the Page's,
    // so the preview needs both identities and the owner's choice between them.
    // Resolved per surface by advertiserFor.
    instagram: pageProfile?.instagram
      ? {
          name: pageProfile.instagram.username || null,
          avatar_url: pageProfile.instagram.picture_url || null,
        }
      : null,
    instagram_mode: getPlanInstagramMode(plan.plan_data),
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

  // Manually add an ad to a chosen ad set. Not a blank append: the hook's addAd
  // also moves the plan's ad count and records the change in the chat's edit
  // ledger, so Blot re-checks the budget split against the new count rather than
  // the change landing silently. The box shows up in the nav on click (the hook
  // writes it optimistically); we focus it first so the re-render opens it.
  async function handleAddAd(adSetIndex) {
    if (addingAd) return;
    setAddingAd(true);
    setAddError(null);
    try {
      const res = await addAd(adSetIndex, {
        landingUrl: planLandingUrl,
        // Focus the new ad the moment its box is in the cache, not before —
        // pointing ?ad= at an index that doesn't exist yet makes the staged
        // view's snap-down effect bounce the focus straight back to ad 1.
        onOptimistic: (adIndex) => {
          if (typeof window === "undefined") return;
          const url = new URL(window.location.href);
          url.searchParams.set("ad", String(adIndex));
          window.history.replaceState(null, "", url.toString());
        },
      });
      // The ad saved but the plan's ad count didn't move, so Blot won't be
      // asked to re-check the budget for it. Say so — silently skipping that
      // review is the one part of this the user can't see for themselves.
      if (res && res.count_synced === false) {
        setAddError("Ad added, but the plan's ad count didn't update, so Blot hasn't re-checked the budget. Try adding another or reload.");
      }
    } catch (err) {
      setAddError(err?.message || "Couldn't add the ad. Try again.");
    } finally {
      setAddingAd(false);
    }
  }

  return (
    <div className="h-full min-h-0 flex flex-col @container/creative">
      {/* "Add ad" lives in the campaign header (page-title row) via the header
          action slot — see headerActionSlot.js — so it stays out of the content
          and the same header button reads "Add an ad set" on the Ad sets step. */}
      {!readOnly && !isGenerating && !hideNav && headerActionEl && createPortal(
        <AddAdButton adSetNames={adSetNames} onAdd={handleAddAd} loading={addingAd} />,
        headerActionEl,
      )}
      {addError && (
        <p className="shrink-0 px-4 pt-2 text-[12px] text-apricot-deep">{addError}</p>
      )}
      <div className="flex-1 min-h-0">
        <CreativeStagedView
          hideNav={hideNav}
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
          generationProgress={isGenerating ? phaseState.generation_progress : null}
          readOnly={readOnly}
        />
      </div>
    </div>
  );
}

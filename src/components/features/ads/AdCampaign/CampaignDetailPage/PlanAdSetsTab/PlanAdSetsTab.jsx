"use client";

import { useState } from "react";
import { PlusIcon } from "@heroicons/react/24/outline";
import { useCampaignPlan } from "@/hooks/campaign";
import { useCohortDraft } from "@/hooks/cohort/useCohortDraft";
import { getPhaseState, PHASE_STATUSES } from "@/lib/ai/agents/blot/creativePhase/phaseState";
import { getAdSets, getAdSetDestination } from "@/lib/ads/plan/adSetAccessors";
import GeneratingBanner from "../GeneratingBanner";
import { classifyCreativeImpact } from "@/lib/ads/plan/classifyCreativeImpact";
import {
  buildAdSetDestinationUpdate, buildAddAdSet, buildRemoveAdSet,
} from "@/lib/ads/plan/adSetEditTransforms";
import PlanAdSetCard from "./PlanAdSetCard";
import RegenConsentBanner from "./RegenConsentBanner";
import AddAdSetModal from "./AddAdSetModal";
import AdSetNavRail from "./AdSetNavRail";

// Kick off a Blot advice turn from a UI action — posts the text as a user
// message and streams Blot's reply with a thinking indicator (same bridge the
// creative regen + report cards use). Deliberately does NOT pin the campaign:
// a pin forces ANALYZE mode (route.js), which reads live performance and can't
// reason about a planning-stage plan. Unpinned, the plan reaches Blot as
// pageContext.plan_data (the user is viewing it), so Blot advises with the
// full plan in hand — and, on the recompute path, proposes a plan-update card
// (propose_plan_edit) the user approves to apply.
function askBlot(text) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("blot:auto-send", { detail: { text } }));
}

// User-voiced prompts (auto-send posts them as the user's message).
//
// Recompute is Option A — consent-gated re-strategy: Blot weighs the whole
// funnel and, if it recommends proceeding, puts up ONE plan-update card with
// every change (the new ad set, the budget to fund it, any ad/objective ripple)
// that applies on approval. The user has the final say.
//
// Manual stays advisory — the user already added the set via the UI, so Blot
// just coaches the setup (no auto-edit).
const RECOMPUTE_PROMPT =
  "I want to add another ad set to this campaign. Think it through end to end before you answer: is there enough budget to support one, should it test a different audience or angle than what's already running, and does it ripple anywhere else — budget up, the objective, or the extra ads the new set will need? If you'd recommend it, put up a single plan update with everything you'd change so I can approve it in one go. If you'd advise against it, tell me why. I have the final say.";
const MANUAL_PROMPT =
  "I just added another ad set to this campaign myself. Give me your honest read before I set it up: is there enough budget to run another ad set here, should it test a different audience or angle than what's already running, and anything I should watch out for? Then help me decide what this new ad set should target.";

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
  const [showAddModal, setShowAddModal] = useState(false);

  if (!plan?.id) {
    return (
      <div className="min-w-0 mx-auto w-full pb-8 max-w-2xl">
        <p className="text-[13px] text-slate/60">Loading ad sets…</p>
      </div>
    );
  }

  const planData = plan.plan_data || {};
  const adSets = getAdSets(planData);
  const hasCreatives = (draft?.creatives?.length || 0) > 0;
  // While the creative batch is generating, lock editing — a half-built plan
  // shouldn't shift under the user. Also locked once pushed to Meta (read-only
  // record). Matches the Campaign brief's isEditable gate.
  const generating = getPhaseState(draft?.locked_state).status === PHASE_STATUSES.GENERATING;
  const isEditable = plan.status !== "pushed" && !generating;

  async function updatePlan(partial) {
    if (!partial || Object.keys(partial).length === 0) return;
    const res = await fetch(`/api/plans/${plan.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan_data: partial }),
    });
    const data = await res.json().catch(() => ({}));
    // Throw on failure so the editing modal keeps its loading state, surfaces
    // the error, and stays open instead of silently closing on a failed save.
    if (!res.ok || !data?.plan) throw new Error(data?.error || `Save failed (${res.status})`);
    // Write the server's response straight into the cache (no refetch) so the
    // page updates the instant the modal closes — same optimistic path the
    // Campaign brief uses.
    await mutate({ plan: data.plan }, { revalidate: false });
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

  // "Add it myself" — append the ad set (a clone of the last, so it inherits
  // grounded defaults the user edits), then hand off to Blot for a review pass.
  async function handleAddManually() {
    setShowAddModal(false);
    await updatePlan(buildAddAdSet(planData));
    askBlot(MANUAL_PROMPT);
  }

  // "See what Blot recommends" (Option A) — Blot weighs the full funnel and, if
  // it recommends adding the set, surfaces one plan-update card the user approves
  // to apply every change at once. Consent-gated; the user has the final say.
  function handleRecompute() {
    setShowAddModal(false);
    askBlot(RECOMPUTE_PROMPT);
  }

  return (
    // Three-track layout: a left rail, the centered content, and a right spacer
    // that MIRRORS the rail's width — so the content column stays centered in the
    // panel whether or not the rail is showing, at any panel width. Below the
    // rail's breakpoint the gutters collapse and the content centers on its own
    // (mx-auto). The @container context is the campaign detail tree, so this
    // reshapes with the PANEL width, not the viewport.
    <div className="min-w-0 mx-auto w-full pb-8 max-w-2xl @min-[880px]:max-w-6xl flex flex-col @min-[880px]:flex-row @min-[880px]:gap-6">
      {/* Left rail — a jump menu of ad sets so a long list is one click away
          instead of a scroll. Shown for any 1+ ad sets; hidden only when the
          panel is too narrow to fit a side rail without crowding the cards, or
          before any ad set exists (the "not built yet" empty state). */}
      {adSets.length > 0 && (
        <div className="hidden @min-[880px]:block w-44 shrink-0">
          <AdSetNavRail adSets={adSets} planData={planData} />
        </div>
      )}
      <div className="min-w-0 flex-1 flex justify-center">
      <div className="min-w-0 w-full max-w-2xl">
      {/* Title + "Add an ad set" share one row (button right-aligned), matching
          the Campaign brief's section header rhythm. Description sits below. */}
      <div className="flex items-center justify-between gap-3 mb-2">
        <h2 className="text-[15px] font-semibold text-ink">Ad sets</h2>
        {isEditable && (
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="shrink-0 inline-flex items-center gap-1.5 text-[12px] font-medium text-plum hover:text-plum/80 transition-colors"
          >
            <PlusIcon className="w-4 h-4" /> Add an ad set
          </button>
        )}
      </div>
      <p className="text-[13px] text-slate leading-relaxed mb-4">
        Each ad set controls who sees the ads and where leads land. One can use an Instant Form while another sends people to your site.
      </p>

      {generating && <GeneratingBanner />}

      {pendingRegen && (
        <div className="mb-4">
          <RegenConsentBanner
            reason={pendingRegen.reason}
            busy={regenBusy}
            onKeep={() => setPendingRegen(null)}
            onRegenerate={handleRegenerate}
          />
        </div>
      )}

      {adSets.length === 0 ? (
        <p className="text-[13px] text-slate/70">
          No ad sets yet. They&apos;re built with your plan — finish the brief and they&apos;ll appear here.
        </p>
      ) : (
        <div className="space-y-3">
          {adSets.map((adSet, i) => (
            // `id` is the rail's scroll anchor; scroll-mt keeps the card clear of
            // the sticky tab header when jumped to.
            <div key={adSet.id ?? i} id={`adset-${i}`} className="scroll-mt-4">
              <PlanAdSetCard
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
            </div>
          ))}
        </div>
      )}

      <AddAdSetModal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        onRecompute={handleRecompute}
        onManual={handleAddManually}
      />
      </div>
      </div>
      {/* Right spacer mirrors the rail so the content column stays centered. */}
      {adSets.length > 0 && <div aria-hidden className="hidden @min-[880px]:block w-44 shrink-0" />}
    </div>
  );
}

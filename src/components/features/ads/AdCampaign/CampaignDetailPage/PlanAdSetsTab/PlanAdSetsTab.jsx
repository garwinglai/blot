"use client";

import { useState } from "react";
import { PlusIcon } from "@heroicons/react/24/outline";
import { useCampaignPlan } from "@/hooks/campaign";
import { useCohortDraft } from "@/hooks/cohort/useCohortDraft";
import { getPhaseState, PHASE_STATUSES } from "@/lib/ai/agents/blot/creativePhase/phaseState";
import { getAdSets, getAdSetDestination } from "@/lib/ads/plan/adSetAccessors";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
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
// planId scopes the chat to THIS plan (unpinned) so Blot reads the current plan
// structure even before it has adopted the plan into conversation metadata — the
// fix for "how many ad sets?" answering from stale chat instead of the real plan.
function askBlot(text, planId = null) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("blot:auto-send", { detail: { text, planId } }));
}

// User-voiced prompts (auto-send posts them as the user's message, so they read
// like something the user typed — short + natural). The detailed behavior lives
// where it belongs (Blot's system prompt + the propose_plan_edit tool
// description), NOT stuffed into the visible message:
//   - Recompute → Blot gives its read + recommendation and ASKS before proposing
//     a plan-update card (consultative, not a forced card). See proposePlanEdit.
//   - Manual → the user already added the set via the UI, so Blot coaches it.
const RECOMPUTE_PROMPT = "Add a new ad set for me.";
const MANUAL_PROMPT = "I just added a new ad set myself. What should I know before I set it up?";

// Resizable rail bounds (px). Narrow default so the card gets the room; the user
// drags wider when the ad-set names run long.
const RAIL_MIN_W = 96;
const RAIL_MAX_W = 340;
const RAIL_DEFAULT_W = 128;
const RAIL_WIDTH_KEY = "adSetRailWidth";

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
  // A structural mutation (add / remove ad set) is in flight — dims the content
  // + shows a spinner so the change is visible while the PATCH round-trips.
  const [busy, setBusy] = useState(false);
  // Resizable rail width (px), draggable via the divider. Persisted so it sticks
  // across visits. Clamped to a sane range so it can't be dragged to nothing or
  // eat the whole panel.
  const [railWidth, setRailWidth] = useState(() => {
    if (typeof window === "undefined") return RAIL_DEFAULT_W;
    const v = Number(window.localStorage.getItem(RAIL_WIDTH_KEY));
    return Number.isFinite(v) && v >= RAIL_MIN_W && v <= RAIL_MAX_W ? v : RAIL_DEFAULT_W;
  });

  // Drag the divider to resize the rail. Handlers are local to the drag so the
  // width captured at pointer-down stays stable (no stale-closure math), and the
  // final width persists on release.
  function startRailDrag(e) {
    e.preventDefault();
    const startX = e.clientX;
    const startW = railWidth;
    let latest = startW;
    const move = (ev) => {
      latest = Math.min(RAIL_MAX_W, Math.max(RAIL_MIN_W, startW + (ev.clientX - startX)));
      setRailWidth(latest);
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      document.body.style.userSelect = "";
      if (typeof window !== "undefined") window.localStorage.setItem(RAIL_WIDTH_KEY, String(latest));
    };
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
  }

  // One ad set per page — the rail switches which set is shown (not a scroll).
  // Seed from the ?adset= URL param so the view is deep-linkable and survives a
  // refresh, mirroring the Ads page's ?ad= pattern.
  const [selectedIndex, setSelectedIndex] = useState(() => {
    if (typeof window === "undefined") return 0;
    const n = Number(new URL(window.location.href).searchParams.get("adset"));
    return Number.isInteger(n) && n >= 0 ? n : 0;
  });

  // Reflect the selected ad set in the URL (replaceState — no router push) so the
  // page behaves like a page: back/forward + refresh land on the same set.
  function selectAdSet(i) {
    setSelectedIndex(i);
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.set("adset", String(i));
    window.history.replaceState(null, "", url.toString());
  }

  if (!plan?.id) {
    return (
      <div className="min-w-0 w-full pb-8">
        <p className="text-[13px] text-slate/60">Loading ad sets…</p>
      </div>
    );
  }

  const planData = plan.plan_data || {};
  const adSets = getAdSets(planData);
  // Clamp so a removed set can't leave the view pointing past the end.
  const activeIndex = adSets.length ? Math.min(Math.max(selectedIndex, 0), adSets.length - 1) : 0;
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

  // "Add it myself" — append a fresh broad ad set (the user edits it), land on
  // the new set, then hand off to Blot for a review pass.
  async function handleAddManually() {
    setShowAddModal(false);
    const newIndex = adSets.length; // buildAddAdSet appends to the end
    setBusy(true);
    try {
      await updatePlan(buildAddAdSet(planData));
      selectAdSet(newIndex);
    } finally {
      setBusy(false);
    }
    askBlot(MANUAL_PROMPT, plan.id);
  }

  // Remove a set, then move the view to a set that still exists. Busy state so
  // the user sees the change land instead of a silent swap.
  async function handleRemoveAdSet(i) {
    setBusy(true);
    try {
      await updatePlan(buildRemoveAdSet(planData, i));
      selectAdSet(Math.max(0, i - 1));
    } finally {
      setBusy(false);
    }
  }

  // "See what Blot recommends" (Option A) — Blot weighs the full funnel and, if
  // it recommends adding the set, surfaces one plan-update card the user approves
  // to apply every change at once. Consent-gated; the user has the final say.
  function handleRecompute() {
    setShowAddModal(false);
    askBlot(RECOMPUTE_PROMPT, plan.id);
  }

  return (
    // Left rail + content, left-aligned as a group. The rail is ALWAYS shown
    // (it's the page switcher for the ad sets) — it never drops out on a narrow
    // panel. It stays narrow so it doesn't eat real estate; its labels truncate
    // and a hover tooltip surfaces the full name. The content column caps at the
    // Campaign brief's width (max-w-2xl) so the card doesn't stretch with the
    // panel — it stays readable, docked against the rail.
    <div className="min-w-0 w-full pb-8 flex">
      {adSets.length > 0 && (
        <>
          <div className="shrink-0 min-w-0" style={{ width: railWidth }}>
            <AdSetNavRail adSets={adSets} planData={planData} activeIndex={activeIndex} onSelect={selectAdSet} />
          </div>
          {/* Draggable divider — resize the rail. Wide hit area, thin visible line
              that lights up on hover/drag. touch-none so a touch drag resizes
              instead of scrolling. */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize ad set menu"
            onPointerDown={startRailDrag}
            className="group/resize shrink-0 w-3 cursor-col-resize flex justify-center touch-none select-none"
          >
            <div className="w-px bg-slate/15 group-hover/resize:bg-plum/40 transition-colors" />
          </div>
        </>
      )}
      <div className="min-w-0 flex-1 max-w-2xl pl-1">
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
        // One ad set per page — only the rail-selected set renders. Keyed by the
        // active index so switching sets remounts the card (fresh editor state).
        // A busy overlay covers add/remove so the change is visible mid-PATCH.
        <div className="relative">
          {busy && (
            <div className="absolute inset-0 z-10 flex items-center justify-center rounded-lg bg-paper/70">
              <LoadingSpinner size="sm" />
            </div>
          )}
          <PlanAdSetCard
            key={adSets[activeIndex]?.id ?? activeIndex}
            index={activeIndex}
            adSet={adSets[activeIndex]}
            planData={planData}
            destination={getAdSetDestination(planData, adSets[activeIndex])}
            canRemove={adSets.length > 1}
            isEditable={isEditable && !busy}
            onSetDestination={(loc) => editWithImpact(buildAdSetDestinationUpdate(planData, activeIndex, loc), "destination")}
            onSave={updatePlan}
            onRemove={() => handleRemoveAdSet(activeIndex)}
          />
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
  );
}

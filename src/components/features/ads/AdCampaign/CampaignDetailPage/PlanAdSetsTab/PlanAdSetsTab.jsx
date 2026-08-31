"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { PlusIcon } from "@heroicons/react/24/outline";
import { useHeaderActionSlot } from "../headerActionSlot";
import { useCampaignPlan } from "@/hooks/campaign";
import { useCohortDraft } from "@/hooks/cohort/useCohortDraft";
import { getPhaseState, PHASE_STATUSES } from "@/lib/ai/agents/blot/creativePhase/phaseState";
import { getAdSets, getAdSetDestination, getCreativeAdSetIndex } from "@/lib/ads/plan/adSetAccessors";
import { adSetNavLabel } from "@/lib/ads/plan/naming";
import { broadcastPlanAdsUpdate } from "@/hooks/cohort/planAdsBroadcast";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { Button } from "@/components/ui";
import {
  buildAdSetDestinationUpdate, buildAddAdSet,
} from "@/lib/ads/plan/adSetEditTransforms";
import PlanAdSetCard from "./PlanAdSetCard";
import AdSetNavRail from "./AdSetNavRail";
import RemoveAdSetModal from "./RemoveAdSetModal";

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
 * See BLOT-AD-SETS-PAGE-PLAN.md.
 */
export default function PlanAdSetsTab({ campaign, selectedIndex: selectedIndexProp, hideRail = false }) {
  const { plan, mutate } = useCampaignPlan(campaign?.id);
  const { draft } = useCohortDraft(campaign?.id ? plan?.id : null);
  // The "Add an ad set" button renders in the campaign header (page-title row)
  // via this slot, so it doesn't eat a content row on the page.
  const headerActionEl = useHeaderActionSlot();
  // A structural mutation (add / remove ad set) is in flight — dims the content
  // + shows a spinner so the change is visible while the PATCH round-trips.
  const [busy, setBusy] = useState(false);
  // The ad set the owner clicked the bin on, held until they confirm. Removing
  // one now deletes its ads, so the click opens a dialog rather than acting.
  const [pendingRemoval, setPendingRemoval] = useState(null);
  const [removeError, setRemoveError] = useState(null);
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
  // When the builder's tree owns navigation it passes the selected index down;
  // this local state is the standalone fallback for the rail below.
  const [internalIndex, setInternalIndex] = useState(() => {
    if (typeof window === "undefined") return 0;
    const n = Number(new URL(window.location.href).searchParams.get("adset"));
    return Number.isInteger(n) && n >= 0 ? n : 0;
  });
  const selectedIndex = Number.isInteger(selectedIndexProp) ? selectedIndexProp : internalIndex;
  const setSelectedIndex = setInternalIndex;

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
        <p className="text-[13px] text-slate">Loading ad sets…</p>
      </div>
    );
  }

  const planData = plan.plan_data || {};
  const adSets = getAdSets(planData);
  // Clamp so a removed set can't leave the view pointing past the end.
  const activeIndex = adSets.length ? Math.min(Math.max(selectedIndex, 0), adSets.length - 1) : 0;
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
    // A strategic ad-set edit is recorded in the edit ledger — nudge the chat's
    // ledger card to reflect the new entry.
    if (data.edit_ledger && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("blot:ledger-updated", { detail: { ledger: data.edit_ledger } }));
    }
  }

  // "Add an ad set" — append a fresh broad ad set and land on it. The button is a
  // direct action now: no modal, no chat hand-off. If the user wants Blot to weigh
  // in on whether to add one (and set up its targeting, ads, and creatives), they
  // ask Blot in chat, where it recommends and proposes the change for approval.
  async function handleAddAdSet() {
    const newIndex = adSets.length; // buildAddAdSet appends to the end
    setBusy(true);
    try {
      await updatePlan(buildAddAdSet(planData));
      selectAdSet(newIndex);
    } finally {
      setBusy(false);
    }
  }

  /**
   * Remove a set AND its ads, then move the view to a set that still exists.
   *
   * ⚠️ NOT A PLAN PATCH ANY MORE. An ad set lives on plan_data and its ads live
   * on the cohort row; patching only the first is what let deleted ads come back
   * under a neighbouring set. The route writes both in one ordered call, and
   * returns the same envelope the ads route does so one broadcast updates the
   * plan cache, the cohort cache, and the chat's ledger card together.
   */
  async function handleRemoveAdSet(i) {
    setBusy(true);
    setRemoveError(null);
    try {
      const res = await fetch(`/api/plans/${plan.id}/ad-sets`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ad_set_index: i }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Couldn't remove the ad set (${res.status})`);
      broadcastPlanAdsUpdate(plan.id, data);
      if (data.plan) await mutate({ plan: data.plan }, { revalidate: false });
      setPendingRemoval(null);
      selectAdSet(Math.max(0, i - 1));
    } catch (err) {
      // Keep the dialog open on failure — closing it over an ad set that is
      // still there reads as a delete that worked.
      setRemoveError(err?.message || "Couldn't remove the ad set. Try again.");
    } finally {
      setBusy(false);
    }
  }

  /** How many ad boxes sit in a given set, for the confirm dialog's count. */
  function adsInSet(i) {
    const creatives = Array.isArray(draft?.creatives) ? draft.creatives : [];
    return creatives.filter((c) => getCreativeAdSetIndex(c, planData) === i).length;
  }

  return (
    // Left rail + content, left-aligned as a group. The rail is ALWAYS shown
    // (it's the page switcher for the ad sets) — it never drops out on a narrow
    // panel. It stays narrow so it doesn't eat real estate; its labels truncate
    // and a hover tooltip surfaces the full name. The content column caps at the
    // Campaign brief's width (max-w-2xl) so the card doesn't stretch with the
    // panel — it stays readable, docked against the rail.
    <div className="min-w-0 w-full pb-8 flex">
      {adSets.length > 0 && !hideRail && (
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
      {/* "Add an ad set" lives in the campaign header (page-title row) via the
          header action slot — see headerActionSlot.js — so it stays out of the
          content and the same header button switches to "Add ad" on the Ads
          step. Only the section title sits here. */}
      {isEditable && !hideRail && headerActionEl && createPortal(
        <Button
          variant="primary"
          size="sm"
          onClick={handleAddAdSet}
          disabled={busy}
          className="shrink-0 gap-1.5"
        >
          <PlusIcon className="w-4 h-4" /> Add an ad set
        </Button>,
        headerActionEl,
      )}
      <h2 className="text-[15px] font-semibold text-ink mb-2">Ad sets</h2>
      <p className="text-[13px] text-slate leading-relaxed mb-4">
        Each ad set controls who sees the ads and where leads land. One can use an Instant Form while another sends people to your site.
      </p>

      {adSets.length === 0 ? (
        <p className="text-[13px] text-slate">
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
            onSetDestination={(loc) => updatePlan(buildAdSetDestinationUpdate(planData, activeIndex, loc))}
            onSave={updatePlan}
            onRemove={() => { setRemoveError(null); setPendingRemoval(activeIndex); }}
          />
        </div>
      )}

      <RemoveAdSetModal
        isOpen={pendingRemoval != null}
        name={pendingRemoval != null ? adSetNavLabel(adSets[pendingRemoval], pendingRemoval, { planData }) : null}
        adCount={pendingRemoval != null ? adsInSet(pendingRemoval) : 0}
        isRemoving={busy}
        error={removeError}
        onConfirm={() => handleRemoveAdSet(pendingRemoval)}
        onCancel={() => { setPendingRemoval(null); setRemoveError(null); }}
      />

      </div>
    </div>
  );
}

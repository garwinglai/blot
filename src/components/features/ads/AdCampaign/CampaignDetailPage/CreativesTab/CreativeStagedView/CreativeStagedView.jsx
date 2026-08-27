"use client";

import { useEffect, useCallback, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { CheckIcon } from "@heroicons/react/24/solid";
import CreativeNavList from "./CreativeNavList";
import CreativePreviewArea from "./CreativePreviewArea";
import CreativeEmptyPane from "./CreativeEmptyPane";
import CreativeCommitPane from "./CreativeCommitPane";
import BlobbyHeader from "@/components/ui/BlobbyHeader";
import { isCreativeStarted } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { buildAdName, adSetNavLabel } from "@/lib/ads/plan/naming";
import { getAdSets, getCreativeAdSetIndex } from "@/lib/ads/plan/adSetAccessors";
import { CREATIVE_GEN_ESTIMATES, creativeMediaType, describeCreativeMix, summarizeCreativeGen } from "@/lib/ads/creative/creativeGenEstimate";

// Resizable nav bounds (px) for the wide side-by-side layout. Default matches
// the prior fixed width; drag the divider to widen when ad-set names run long.
const NAV_MIN_W = 112;
const NAV_MAX_W = 360;
const NAV_DEFAULT_W = 141;
const NAV_WIDTH_KEY = "adsNavWidth";

/**
 * Merge the live (in-progress, un-PATCHed) form values onto a creative
 * so callers can derive an up-to-the-keystroke status. We can't wait for
 * the 600ms debounced PATCH to land before un-checking the nav row —
 * the user expects immediate feedback when they clear a required field.
 */
function applyOverlay(creative, overlay) {
  if (!creative || !overlay) return creative;
  const next = { ...creative };
  if ("hook" in overlay) next.hook = overlay.hook;
  if ("cta" in overlay) next.cta = overlay.cta;
  if ("asset_id" in overlay) next.asset_id = overlay.asset_id;

  const touchesCopy =
    "primary_text" in overlay || "headline" in overlay || "description" in overlay;
  if (touchesCopy) {
    const baseCopy = creative.copy || {};
    const wrap = (text) =>
      typeof text === "string" && text.trim().length > 0
        ? [{ text, length: text.length }]
        : [];
    next.copy = {
      primary_texts: "primary_text" in overlay ? wrap(overlay.primary_text) : (baseCopy.primary_texts || []),
      headlines: "headline" in overlay ? wrap(overlay.headline) : (baseCopy.headlines || []),
      descriptions: "description" in overlay ? wrap(overlay.description) : (baseCopy.descriptions || []),
    };
  }
  return next;
}

/**
 * Staged editor view: left nav (angles → ads) | right preview + editable fields.
 *
 * Renders whenever cohort_drafts has rows — including DURING generation,
 * so each ad streams into the nav as runBatch completes it. The user sees
 * the per-ad progress in real time instead of staring at a generic spinner.
 *
 * The active ad lives in the URL (`?ad=N`) so refresh, share-link, and chat
 * all stay in sync. Chat reads the same query param via
 * pageContext.active_ad_index so Blot's advice scopes to whatever the user
 * has selected. No internal selection state — URL is the single source of truth.
 *
 * generationProgress (optional) — when present, renders a top banner with
 * "Generating ad N of M" so the user has a clear progress signal alongside
 * the streaming nav items. Pass null when not in the generating phase.
 */
export default function CreativeStagedView({ draft, brand, products, planId, planData = null, planLandingUrl, leadDestination = null, leadFormName = null, leadFormSpec = null, onLeadFormSaved = null, onDeleteAd = null, generationProgress = null, readOnly = false, hideNav = false }) {
  const creatives = draft?.creatives || [];
  // Collapse state lives here so the column width can shrink when the
  // user hides the nav — no point keeping a 112px empty column visible.
  // Only applies in wide-panel layout; the narrow top-strip layout
  // doesn't collapse.
  const [isNavCollapsed, setIsNavCollapsed] = useState(false);
  // Draggable nav width (wide layout only). Persisted + clamped. `navDragging`
  // suppresses the width transition mid-drag so it tracks the pointer 1:1.
  const [navWidth, setNavWidth] = useState(() => {
    if (typeof window === "undefined") return NAV_DEFAULT_W;
    const v = Number(window.localStorage.getItem(NAV_WIDTH_KEY));
    return Number.isFinite(v) && v >= NAV_MIN_W && v <= NAV_MAX_W ? v : NAV_DEFAULT_W;
  });
  const [navDragging, setNavDragging] = useState(false);

  // Drag the divider to resize the nav. Handlers are local to the drag so the
  // width captured at pointer-down stays stable; the final width persists.
  function startNavDrag(e) {
    e.preventDefault();
    const startX = e.clientX;
    const startW = navWidth;
    let latest = startW;
    setNavDragging(true);
    const move = (ev) => {
      latest = Math.min(NAV_MAX_W, Math.max(NAV_MIN_W, startW + (ev.clientX - startX)));
      setNavWidth(latest);
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      document.body.style.userSelect = "";
      setNavDragging(false);
      if (typeof window !== "undefined") window.localStorage.setItem(NAV_WIDTH_KEY, String(latest));
    };
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
  }
  // Live overlay of the user's in-progress field edits. Lives at this
  // level so both the preview (for real-time copy/CTA/asset rendering)
  // and the nav (for real-time status derivation) can read it.
  const [liveOverlay, setLiveOverlay] = useState({});
  const onPreviewChange = useCallback((key, value) => {
    setLiveOverlay((prev) => ({ ...prev, [key]: value }));
  }, []);

  // An approved change just landed on this plan from outside the form (the chat's
  // regeneration card, the canvas editor). The overlay only holds local preview
  // overrides, and every one of them is stale the moment the server writes — keep
  // them and the preview would keep showing the old copy over the new draft.
  useEffect(() => {
    if (typeof window === "undefined" || !planId) return;
    function onExternalWrite(e) {
      if (e?.detail?.planId && e.detail.planId !== planId) return;
      setLiveOverlay({});
    }
    window.addEventListener("blot:ad-image-updated", onExternalWrite);
    return () => window.removeEventListener("blot:ad-image-updated", onExternalWrite);
  }, [planId]);
  const searchParams = useSearchParams();

  const urlIdx = parseAdParam(searchParams?.get("ad"));
  const focusedAdIndex = creatives.some((c) => c.ad_index === urlIdx)
    ? urlIdx
    : (creatives[0]?.ad_index ?? 0);

  // Snap URL down if the focused ad disappears (e.g. user said "remove ad 3").
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (creatives.length === 0) return;
    if (!creatives.some((c) => c.ad_index === urlIdx)) {
      const nextIdx = creatives[0]?.ad_index ?? 0;
      writeAdParam(nextIdx);
    }
  }, [creatives, urlIdx]);

  const onFocus = useCallback((idx) => writeAdParam(idx), []);

  const focused = creatives.find((c) => c.ad_index === focusedAdIndex) || creatives[0] || null;

  // Ads the user chose to fill in by hand ("Build it myself"). An unstarted box
  // shows the empty pane by default, so this is what flips it to the real form
  // before there's any content in it. Per-ad and per-session: once they type
  // anything the box is started and the override stops mattering.
  const [manualAdIndexes, setManualAdIndexes] = useState(() => new Set());
  const onBuildManually = useCallback((creative) => {
    if (creative?.ad_index == null) return;
    setManualAdIndexes((prev) => new Set(prev).add(creative.ad_index));
  }, []);

  // Back out of the blank form. "Build it myself" is a one-click decision, and
  // landing on an empty form is where a lot of people change their mind and
  // would rather hand it to Blot — so dropping the override puts the two ways
  // forward back on screen. Only offered while the box is still empty (see the
  // guard on the render branch), so this never throws away real work.
  const onExitManual = useCallback((creative) => {
    if (creative?.ad_index == null) return;
    setManualAdIndexes((prev) => {
      if (!prev.has(creative.ad_index)) return prev;
      const next = new Set(prev);
      next.delete(creative.ad_index);
      return next;
    });
  }, []);

  // Ads handed to Blot in chat. Held HERE, not in the empty pane, so the
  // spinner survives the user clicking through other ads and coming back — the
  // build is a conversation that runs for several turns, not a single request.
  const [askedAdIndexes, setAskedAdIndexes] = useState(() => new Set());
  const setAsked = useCallback((adIndex, on) => {
    setAskedAdIndexes((prev) => {
      const next = new Set(prev);
      if (on) next.add(adIndex);
      else next.delete(adIndex);
      return next;
    });
  }, []);

  // Forget both per-ad flags for any box that no longer exists.
  //
  // ad_index is max+1, so DELETING the last ad frees its index and the next
  // "Add ad" gets the same number back. Without this prune, a box the user had
  // opened with "Build it myself" (or handed to Blot) left its index behind, and
  // the brand-new ad that inherited that index opened straight into the form —
  // no empty state, no choice between building it themselves and asking Blot.
  // Pruning against the live list also covers deletes made from chat, not just
  // the trash icon.
  useEffect(() => {
    const live = new Set(creatives.map((c) => c?.ad_index));
    const prune = (prev) => {
      const next = new Set([...prev].filter((i) => live.has(i)));
      return next.size === prev.size ? prev : next;
    };
    setManualAdIndexes(prune);
    setAskedAdIndexes(prune);
  }, [creatives]);

  // Hand the empty box to Blot in chat. The message goes out IMMEDIATELY — the
  // creative-phase start call is fired alongside it, not awaited. Awaiting it
  // was a visible ~1s stall before the user's own message appeared, and it's
  // redundant in this flow anyway: the phase is already started (these boxes
  // exist because it ran), and the stream route now also recognises the plan
  // panel + focused ad on its own.
  const onAskBlot = useCallback(async (creative) => {
    if (typeof window === "undefined" || !planId || creative?.ad_index == null) return;
    // Pin ?ad= before sending. The chat reads it as active_ad_index, and that
    // param is what tells the stream route this turn is per-ad creative work —
    // without it the campaign-pinned conversation answers in analyst mode. The
    // focused ad can be a fallback (first in the list) that never wrote the URL,
    // so we can't assume it's already there.
    writeAdParam(creative.ad_index);
    fetch("/api/blot/creative-phase/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan_id: planId }),
    }).catch((e) => {
      console.warn("[creativePhase:client] start fetch failed, turn continues", e?.message);
    });
    setAsked(creative.ad_index, true);
    // BUILD, not "add". The box already exists — the user made it with "+ Add
    // ad" before pressing this button. Asking Blot to "add another ad" sends it
    // after a job that's already done, so it reaches for add_ad, gets refused,
    // and opens its reply by reconciling the contradiction out loud ("that empty
    // box is the ad, no need to add one") — plumbing the user should never see.
    // Naming the real job removes the premise instead of correcting it after.
    //
    // NAME THE AD. "Let's build this ad" left WHICH box entirely to context, and
    // context lost: the roll call lists every empty box with Ad 1 first, so Blot
    // read the deictic "this" as the first one and built Ad 1's angle while the
    // user was sitting on Ad 3 — then the card bound to Ad 3 anyway (the image
    // path resolves the box from the focused ad), so the reply and the button
    // disagreed. The ad number and its angle are the whole point of the click,
    // so they go in the message the user can see, not only in the plumbing.
    const adNumber = creative.ad_index + 1;
    const angleLabel = typeof creative?.angle?.label === "string" ? creative.angle.label.trim() : "";
    const text = angleLabel
      ? `Let's build Ad ${adNumber}, the ${angleLabel} angle.`
      : `Let's build Ad ${adNumber}.`;
    window.dispatchEvent(new CustomEvent("blot:auto-send", {
      // adIndex rides along so the turn carries active_ad_index directly rather
      // than depending on the ?ad= write above having landed first.
      detail: { planId, adIndex: creative.ad_index, text },
    }));
  }, [planId, setAsked]);

  // A creative picked in chat ("Use creative for Ad N") is being written into a
  // box right now. commitCreativeWithVariants owns the lifecycle and announces both
  // ends, so this page can show the work instead of sitting unchanged while a
  // multi-second request runs in the other column.
  const [committing, setCommitting] = useState(null);
  useEffect(() => {
    if (typeof window === "undefined" || !planId) return undefined;
    const onStart = (e) => {
      if (e?.detail?.planId !== planId) return;
      setCommitting({ adIndex: e.detail.adIndex ?? null, startedAt: Date.now() });
    };
    const onEnd = (e) => {
      if (e?.detail?.planId !== planId) return;
      setCommitting(null);
    };
    window.addEventListener("blot:ad-commit-start", onStart);
    window.addEventListener("blot:ad-commit-end", onEnd);
    return () => {
      window.removeEventListener("blot:ad-commit-start", onStart);
      window.removeEventListener("blot:ad-commit-end", onEnd);
    };
  }, [planId]);

  // Cancel — stop whatever Blot is mid-stream on and hand both buttons back.
  const onCancelAskBlot = useCallback((creative) => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new CustomEvent("blot:chat-stop"));
    if (creative?.ad_index != null) setAsked(creative.ad_index, false);
  }, [setAsked]);

  // Reset the overlay whenever the focused ad changes. Without this,
  // the overlay from ad 3 would leak into ad 5's preview and status.
  const lastFocusRef = useRef(focused?.ad_index);
  useEffect(() => {
    if (lastFocusRef.current !== focused?.ad_index) {
      lastFocusRef.current = focused?.ad_index;
      setLiveOverlay({});
    }
  }, [focused?.ad_index]);

  const isGenerating = !!generationProgress;
  const progressCompleted = generationProgress?.completed ?? 0;
  const progressTotal = generationProgress?.total ?? creatives.length;
  const currentAngle = generationProgress?.current_angle || null;

  // Layout adapts to PANEL width (not viewport) via container queries —
  // the panel is user-resizable, so viewport breakpoints would lie. Below
  // ~448px of panel width, side-by-side gets cramped: 150px nav + 300px
  // preview = 450px minimum for a usable preview. Below that we stack: nav
  // strip on top, preview below.
  return (
    <div className="h-full flex flex-col @md/creative:flex-row overflow-hidden">
      {/* CSS var carries the draggable width; the container query decides whether
          to use it (wide, side-by-side) or full-width (narrow, stacked strip). */}
      {/* ⚠️ HIDDEN INSIDE THE DRAFT BUILDER, which lists every ad in its own
          tree — two ad menus a few pixels apart, one of them also showing the
          campaign and the ad sets, is one menu too many. Focus still travels
          through `?ad=`, which both write, so the tree and this pane cannot
          disagree about which ad is open. */}
      <div
        hidden={hideNav}
        style={{ "--nav-w": `${navWidth}px` }}
        className={`shrink-0 w-full max-h-[110px] @md/creative:max-h-none border-b border-slate/10 @md/creative:border-b-0 @md/creative:border-r bg-paper/40 ${
          navDragging ? "" : "transition-[width] duration-150"
        } ${isNavCollapsed ? "@md/creative:w-8" : "@md/creative:w-[var(--nav-w)]"}`}
      >
        <CreativeNavList
          creatives={creatives}
          planData={planData}
          focusedAdIndex={focused?.ad_index}
          onFocus={onFocus}
          isCollapsed={isNavCollapsed}
          onToggleCollapse={() => setIsNavCollapsed((v) => !v)}
          liveOverlay={liveOverlay}
          applyOverlay={applyOverlay}
          generationCompleted={isGenerating ? progressCompleted : null}
          committingAdIndex={committing?.adIndex ?? null}
          requiresLeadForm={leadDestination === "INSTANT_FORM"}
          planFormSpec={leadFormSpec}
        />
      </div>
      {/* Draggable divider — wide layout only, hidden when the nav is collapsed.
          Sits on the nav's right border; the line lights up on hover/drag. */}
      {!isNavCollapsed && !hideNav && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize ad menu"
          onPointerDown={startNavDrag}
          className="group/resize hidden @md/creative:flex shrink-0 w-3 -ml-1.5 z-10 cursor-col-resize justify-center touch-none select-none"
        >
          <div className="w-px bg-transparent group-hover/resize:bg-plum/50 transition-colors" />
        </div>
      )}
      <div className="flex-1 min-h-0 min-w-0">
        {isGenerating ? (
          <GeneratingPane
            creatives={creatives}
            completed={progressCompleted}
            total={progressTotal}
            currentAngle={currentAngle}
          />
        ) : committing
          && (committing.adIndex === focused?.ad_index
            // Unscoped commit (no ad_index on the creative): only take over an
            // ad that has nothing in it, never one already built — otherwise a
            // commit aimed elsewhere would blank a finished ad the user is
            // looking at.
            || (committing.adIndex == null && !isCreativeStarted(focused))) ? (
          // A creative picked in chat is being written into this box. Beats both
          // branches below: the box isn't started yet, so it would otherwise
          // render the empty state's two buttons — inviting a second commit on
          // an ad that's mid-commit.
          <CreativeCommitPane adIndex={committing.adIndex ?? focused?.ad_index ?? null} startedAt={committing.startedAt} />
        ) : isCreativeStarted(focused) || (focused && manualAdIndexes.has(focused.ad_index)) ? (
          <CreativePreviewArea
            creative={focused}
            brand={brand}
            products={products}
            planId={planId}
            planData={planData}
            planLandingUrl={planLandingUrl}
            leadDestination={leadDestination}
            leadFormName={leadFormName}
            leadFormSpec={leadFormSpec}
            onLeadFormSaved={onLeadFormSaved}
            onDeleteAd={onDeleteAd}
            liveOverlay={liveOverlay}
            onPreviewChange={onPreviewChange}
            readOnly={readOnly}
            // Only on a box the user opened by hand that still has nothing in
            // it. The overlay is applied first so the link disappears on the
            // first keystroke, not 600ms later when the PATCH lands.
            onExitManual={
              !readOnly
                && focused
                && manualAdIndexes.has(focused.ad_index)
                && !isCreativeStarted(applyOverlay(focused, liveOverlay))
                ? onExitManual
                : null
            }
          />
        ) : (
          // Box seeded with an angle but nothing built into it yet — keep the
          // body a clean empty state (Blottie + the two ways forward) instead of
          // an empty form. The left nav still lists the angles + ads. The title
          // bar still shows so an empty box can be renamed or deleted.
          <CreativeEmptyPane
            creative={focused}
            planId={planId}
            onDeleteAd={onDeleteAd}
            readOnly={readOnly}
            onBuildManually={onBuildManually}
            onAskBlot={onAskBlot}
            onCancelAskBlot={onCancelAskBlot}
            asked={focused ? askedAdIndexes.has(focused.ad_index) : false}
          />
        )}
      </div>
    </div>
  );
}

// Shown in the right pane while ANY ad is still generating. Replaces the
// preview entirely until the full batch lands. Instead of one global bar that
// sits flat until an ad snaps in (reads as frozen), it renders a live card per
// ad — done rows check off, the current row spins with a rotating substep, the
// rest wait. Motion is always visible and tied to the ads in the left nav.
function GeneratingPane({ creatives, completed, total, currentAngle }) {
  const ordered = (creatives || []).slice().sort((a, b) => (a.ad_index ?? 0) - (b.ad_index ?? 0));
  // Fall back to synthetic rows if the boxes haven't hydrated yet, so the user
  // always sees one row per ad the plan is building.
  const rows = ordered.length ? ordered : Array.from({ length: Math.max(total, 1) }, (_, i) => ({ ad_index: i }));
  const doneCount = Math.min(completed, rows.length);
  // Overall wait is set by the slowest media type in the plan (boxes run
  // concurrently), so a plan with a video reads "2 to 4 minutes", not "a minute".
  // Naming the mix explains WHY: a video in the batch is what stretches the wait.
  const { overallRange } = summarizeCreativeGen(ordered);
  const mix = describeCreativeMix(ordered);
  // The header and the "N of M ready" line stay pinned; only the rows scroll,
  // so a 12-ad plan doesn't push the count off the bottom of the panel. When
  // the rows fit, the whole block still sits centered in the pane.
  return (
    <div className="h-full flex flex-col items-center justify-center px-8 py-6 overflow-hidden">
      <div className="max-w-sm w-full max-h-full min-h-0 flex flex-col">
        <div className="shrink-0 text-center mb-5">
          <BlobbyHeader blottieStatic />
          <h3 className="text-[15px] font-semibold text-ink mb-1">Drafting your ads</h3>
          <p className="text-[12px] text-slate/70 leading-relaxed">
            {mix
              ? `Building ${mix}, with copy for each. This usually takes ${overallRange}.`
              : `Building each ad's image and copy. This usually takes ${overallRange}.`}
          </p>
        </div>
        <ul className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-2 pr-1 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate/20">
          {rows.map((c, i) => (
            <AdDraftCard
              key={c.ad_index ?? i}
              adNumber={i + 1}
              angleLabel={c.angle?.label || null}
              mediaType={creativeMediaType(c)}
              state={i < doneCount ? "done" : i === doneCount ? "generating" : "queued"}
              currentAngle={currentAngle}
            />
          ))}
        </ul>
        <p className="shrink-0 mt-4 text-center text-[11px] text-slate/55 tabular-nums">
          {doneCount} of {rows.length} ready
        </p>
      </div>
    </div>
  );
}

// One row per ad: done (check), generating (spinner + rotating substep), or
// queued (hollow). The generating row is the only one in motion at a time —
// the substep ticker gives moment-to-moment feedback so the wait never reads
// as frozen.
function AdDraftCard({ adNumber, angleLabel, mediaType, state, currentAngle }) {
  const generating = state === "generating";
  const done = state === "done";
  // Per-ad expected time by its media type — so the user knows a video ad takes
  // longer than a static image, and roughly how long each is still running.
  const est = CREATIVE_GEN_ESTIMATES[mediaType] || CREATIVE_GEN_ESTIMATES.image;
  // With enough ads the active row walks below the fold as earlier ones finish.
  // Keep it in view so the live row is always the one the user is looking at.
  // "nearest" means rows already visible don't jump.
  const ref = useRef(null);
  useEffect(() => {
    if (!generating) return;
    ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [generating]);
  return (
    <li
      ref={ref}
      className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors ${
        generating ? "border-plum/30 bg-plum/[0.04]" : "border-slate/12"
      }`}
    >
      <AdDraftIcon state={state} />
      <div className="flex-1 min-w-0">
        <p className={`text-[12px] font-medium truncate ${state === "queued" ? "text-slate/50" : "text-ink"}`}>
          Ad {adNumber}
          {angleLabel && <span className="font-normal text-slate/45"> · {angleLabel}</span>}
        </p>
        {generating ? (
          <CreativeDraftTicker currentAngle={currentAngle} compact />
        ) : (
          <p className="text-[11px] text-slate/55">{done ? "Ready" : est.label}</p>
        )}
      </div>
      {!done && (
        <span className="shrink-0 text-[11px] tabular-nums text-slate/50">{est.short}</span>
      )}
    </li>
  );
}

function AdDraftIcon({ state }) {
  if (state === "done") {
    return (
      <span className="shrink-0 w-5 h-5 rounded-full bg-emerald-600 flex items-center justify-center">
        <CheckIcon className="w-3 h-3 text-white" strokeWidth={3} />
      </span>
    );
  }
  if (state === "generating") {
    return <span className="shrink-0 w-5 h-5 rounded-full border-2 border-plum/25 border-t-plum animate-spin" />;
  }
  return <span className="shrink-0 w-5 h-5 rounded-full border border-slate/25" />;
}

// Rotating substep phrases that give the user a feel for what the generation
// pipeline is doing moment-to-moment. Each phrase names something the
// pipeline ACTUALLY does (read anchors, draft hooks, check word counts,
// strip generic claims) — no marketing-fluff phrases that lie about the
// system. Some interpolate {angle} when the current angle is known.
const DRAFT_PHRASES = [
  "Pulling top reviews",
  "Matching your founder's tone",
  "Drafting hooks for {angle}",
  "Writing primary text",
  "Refining the headline",
  "Generating 3 variants per field",
  "Picking the right CTA",
  "Stripping generic claims",
  "Checking Meta word counts",
  "Comparing to past winners",
  "Aligning copy to {angle}",
  "Building proof into the copy",
];

const TICKER_INTERVAL_MS = 2500;

function pickNextPhrase(prev, currentAngle) {
  const eligible = DRAFT_PHRASES.filter((p) => currentAngle || !p.includes("{angle}"));
  if (eligible.length <= 1) return eligible[0] || DRAFT_PHRASES[0];
  // Avoid immediate repeats so the rotation feels alive.
  const filtered = eligible.filter((p) => p !== prev);
  return filtered[Math.floor(Math.random() * filtered.length)];
}

function CreativeDraftTicker({ currentAngle, compact = false }) {
  const [phrase, setPhrase] = useState(() => pickNextPhrase(null, currentAngle));

  useEffect(() => {
    const id = setInterval(() => {
      setPhrase((prev) => pickNextPhrase(prev, currentAngle));
    }, TICKER_INTERVAL_MS);
    return () => clearInterval(id);
  }, [currentAngle]);

  // Reset to a fresh angle-aware phrase when the angle changes so the user
  // sees the new angle reflected without waiting for the next tick.
  useEffect(() => {
    setPhrase((prev) => pickNextPhrase(prev, currentAngle));
  }, [currentAngle]);

  const hasAnglePlaceholder = phrase.includes("{angle}");
  const rendered = hasAnglePlaceholder
    ? phrase.replace("{angle}", currentAngle || "")
    : phrase;

  // compact: inline status line inside a per-ad card (left-aligned, no top gap,
  // and the trailing "· angle" is dropped since the card already shows it).
  const containerClass = compact
    ? "h-[16px] flex items-center text-[11px] text-plum/80"
    : "mt-4 h-[18px] flex items-center justify-center text-[11px] text-slate/65";

  return (
    <div className={containerClass}>
      <AnimatePresence mode="wait">
        <motion.span
          key={`${phrase}-${currentAngle || "none"}`}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.3, ease: "easeOut" }}
          className="inline-flex items-center gap-1.5 truncate"
        >
          <span>{rendered}</span>
          {currentAngle && !hasAnglePlaceholder && !compact && (
            <span className="text-slate/40">· {currentAngle}</span>
          )}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

function parseAdParam(raw) {
  if (raw == null) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

function writeAdParam(idx) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (idx == null) url.searchParams.delete("ad");
  else url.searchParams.set("ad", String(idx));
  window.history.replaceState(null, "", url.toString());
}

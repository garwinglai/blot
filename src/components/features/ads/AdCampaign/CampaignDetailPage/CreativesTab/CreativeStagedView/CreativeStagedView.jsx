"use client";

import { useEffect, useCallback, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import CreativeNavList from "./CreativeNavList";
import CreativePreviewArea from "./CreativePreviewArea";
import CreativeEmptyPane from "./CreativeEmptyPane";
import BlobbyHeader from "@/components/features/home/WelcomeMessage/BlobbyHeader";
import { isCreativeStarted } from "@/lib/ads/cohortDraft/cohortDraftShape";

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
export default function CreativeStagedView({ draft, brand, products, planId, planLandingUrl, generationProgress = null }) {
  const creatives = draft?.creatives || [];
  // Collapse state lives here so the column width can shrink when the
  // user hides the nav — no point keeping a 112px empty column visible.
  // Only applies in wide-panel layout; the narrow top-strip layout
  // doesn't collapse.
  const [isNavCollapsed, setIsNavCollapsed] = useState(false);
  // Live overlay of the user's in-progress field edits. Lives at this
  // level so both the preview (for real-time copy/CTA/asset rendering)
  // and the nav (for real-time status derivation) can read it.
  const [liveOverlay, setLiveOverlay] = useState({});
  const onPreviewChange = useCallback((key, value) => {
    setLiveOverlay((prev) => ({ ...prev, [key]: value }));
  }, []);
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
      <div
        className={`shrink-0 w-full max-h-[110px] @md/creative:max-h-none border-b border-slate/10 @md/creative:border-b-0 @md/creative:border-r bg-paper/40 transition-[width] duration-150 ${
          isNavCollapsed ? "@md/creative:w-8" : "@md/creative:w-[114px]"
        }`}
      >
        <CreativeNavList
          creatives={creatives}
          focusedAdIndex={focused?.ad_index}
          onFocus={onFocus}
          isCollapsed={isNavCollapsed}
          onToggleCollapse={() => setIsNavCollapsed((v) => !v)}
          liveOverlay={liveOverlay}
          applyOverlay={applyOverlay}
        />
      </div>
      <div className="flex-1 min-h-0 min-w-0">
        {isGenerating ? (
          <GeneratingPane
            completed={progressCompleted}
            total={progressTotal}
            currentAngle={currentAngle}
          />
        ) : isCreativeStarted(focused) ? (
          <CreativePreviewArea
            creative={focused}
            brand={brand}
            products={products}
            planId={planId}
            planLandingUrl={planLandingUrl}
            liveOverlay={liveOverlay}
            onPreviewChange={onPreviewChange}
          />
        ) : (
          // Box seeded with an angle but nothing built into it yet — keep the
          // body a clean empty state (Blottie + chat invite) instead of an
          // empty form. The left nav still lists the angles + ads.
          <CreativeEmptyPane />
        )}
      </div>
    </div>
  );
}

// Shown in the right pane while ANY ad is still generating. Replaces the
// preview entirely until the full batch lands — the user gets a single
// "we're working on it" surface instead of a half-rendered preview that
// changes shape every few seconds. Left nav still shows per-ad status so
// the user can watch rows complete one by one.
function GeneratingPane({ completed, total, currentAngle }) {
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  return (
    <div className="h-full flex flex-col items-center justify-center px-8">
      <div className="max-w-sm w-full text-center">
        <BlobbyHeader blottieStatic />
        <h3 className="text-[15px] font-semibold text-ink mb-1.5">
          Drafting your ads
        </h3>
        <p className="text-[12px] text-slate/70 leading-relaxed mb-5">
          Reading your brand voice and the agreed angles to write hooks, headlines, and body copy for each ad.
        </p>
        <div className="flex items-center justify-between text-[11px] text-slate/65 mb-1.5">
          <span className="tabular-nums">{completed} of {total} done</span>
          <span className="tabular-nums">{pct}%</span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-slate/10 overflow-hidden">
          <div
            className="h-full bg-plum transition-[width] duration-500 ease-out"
            style={{ width: `${pct}%` }}
          />
        </div>
        <CreativeDraftTicker currentAngle={currentAngle} />
      </div>
    </div>
  );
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

function CreativeDraftTicker({ currentAngle }) {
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

  return (
    <div className="mt-4 h-[18px] flex items-center justify-center text-[11px] text-slate/65">
      <AnimatePresence mode="wait">
        <motion.span
          key={`${phrase}-${currentAngle || "none"}`}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.3, ease: "easeOut" }}
          className="inline-flex items-center gap-1.5"
        >
          <span>{rendered}</span>
          {currentAngle && !hasAnglePlaceholder && (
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

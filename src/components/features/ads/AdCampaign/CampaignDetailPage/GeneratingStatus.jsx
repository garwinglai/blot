"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";
import StopGeneratingModal from "./StopGeneratingModal";
import GeneratingPanelBody from "./GeneratingPanelBody";
import GeneratingStrip from "./GeneratingStrip";
import GeneratingTab from "./GeneratingTab";
import useElapsedSeconds from "./useElapsedSeconds";

const OPEN_WIDTH = 240;
const FOLDED_WIDTH = 44;

/**
 * "Generating creatives…" — the build's progress, docked as a column on the builder's right.
 *
 * ⚠️ IT IS A COLUMN, NOT A CARD ON TOP OF THE PAGE (owner call 2026-10-01). It has floated
 * bottom-right (clipped by the panel edge, covered fields), sat in the footer (fought the
 * Auto-agent for one row) and floated centred above the footer (covered the ad being looked
 * at). Docked beside the pane, the pane narrows instead of being covered, so there is no
 * position left where it can hide the thing it reports on. Do not float it again.
 *
 * Opens expanded on every load. Folded, a thin strip still spins and still counts, so the
 * owner never loses sight of the work, and one click brings the list back.
 *
 * Editing is locked during this window (a half-built plan shouldn't be edited under the
 * user), so it says why, counts what has landed, and lists every ad with a tick as each one
 * lands (owner call 2026-09-29). A ticked ad opens from the list. A clock counts from the
 * build's start next to how long builds usually take, so the wait has an edge.
 *
 * Stop ends the build and keeps the ads already made. ⚠️ It asks first — see
 * StopGeneratingModal. It is a square, not an ✕: an ✕ next to a progress indicator reads
 * as "dismiss this", and dismissing is the opposite of what it does.
 */
export default function GeneratingStatus({ onViewAds, onCancel, done = 0, total = 0, inBuild = null, ads = [], onGoToAd = null, startedAt = null }) {
  const [stopping, setStopping] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [open, setOpen] = useState(true);
  const reduceMotion = useReducedMotion();
  const remaining = total > done ? total - done : 0;
  // One clock for both faces, so folding and unfolding never restarts it.
  const elapsed = useElapsedSeconds(startedAt);

  async function handleCancel() {
    if (stopping) return;
    setConfirmOpen(false);
    setStopping(true);
    try {
      await onCancel();
    } finally {
      // The panel unmounts when the draft leaves `generating`; flipping back to "stop" in
      // the gap before that would read as though the click didn't take.
      setStopping(false);
    }
  }

  const shared = { stopping, done, total, elapsed, onToggle: () => setOpen((v) => !v) };

  return (
    <motion.aside
      aria-label="Generating creatives"
      initial={false}
      animate={{ width: open ? OPEN_WIDTH : FOLDED_WIDTH }}
      transition={{ duration: reduceMotion ? 0 : 0.24, ease: [0.22, 0.61, 0.36, 1] }}
      style={{ width: open ? OPEN_WIDTH : FOLDED_WIDTH }}
      className="relative h-full shrink-0"
    >
      {/* The working ring the composer and the old card wore, cut down to the edge that meets
          the pane: the glow fills the rounded panel and the content sits 2px in from its left,
          so a 2px seam shows and curves round the top and bottom corners. Frozen under reduced
          motion; the spinner still turns. */}
      <div className="absolute inset-0 overflow-hidden rounded-l-xl" aria-hidden="true">
        <GlowEffect colors={GLOW_COLORS} mode={reduceMotion ? "static" : "rotate"} blur="none" duration={5} />
      </div>
      <div className="absolute inset-y-0 right-0 left-[2px] overflow-hidden rounded-l-[10px] bg-raised">
        {open ? (
          <GeneratingPanelBody
            {...shared}
            width={OPEN_WIDTH - 2}
            inBuild={inBuild}
            ads={ads}
            onGoToAd={onGoToAd}
            onViewAds={onViewAds}
            onStop={onCancel ? () => setConfirmOpen(true) : null}
          />
        ) : (
          <GeneratingStrip {...shared} />
        )}
      </div>
      <GeneratingTab open={open} reduceMotion={reduceMotion} onToggle={shared.onToggle} />
      <StopGeneratingModal
        isOpen={confirmOpen}
        remaining={remaining}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleCancel}
      />
    </motion.aside>
  );
}

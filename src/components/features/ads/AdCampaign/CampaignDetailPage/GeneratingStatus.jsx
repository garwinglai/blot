"use client";

import { useState } from "react";
import { useReducedMotion } from "motion/react";
import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";
import StopGeneratingModal from "./StopGeneratingModal";

/**
 * "Generating creatives…" — the left half of the wizard footer while the batch runs.
 *
 * ⚠️ IT LIVES IN THE FOOTER, NOT OVER THE PAGE. It used to float bottom-right above the
 * footer, which put it on top of whatever field the owner was reading and let the panel's
 * edge clip its rounded corners and its glow ring. In the footer it has the bar's own
 * padding on every side, so nothing crops it, and it sits in the one strip of this screen
 * that is always visible at any scroll position — beside Review, which is where someone
 * looks when they are waiting to move on.
 *
 * Editing is locked during this window (a half-built plan shouldn't be edited under the
 * user), so it says why, counts what has landed, and hands off to the Ads page where the
 * creatives are actually appearing.
 *
 * The count is the progress: no percentage, no bar, just how many of the ads are done,
 * which is the only number anything here actually knows.
 *
 * Stop ends the build and keeps the ads already made. ⚠️ It asks first — see
 * StopGeneratingModal. It is a square, not an ✕: an ✕ next to a progress indicator reads
 * as "dismiss this", and dismissing is the opposite of what it does.
 */
export default function GeneratingStatus({ onViewAds, onCancel, done = 0, total = 0 }) {
  const [stopping, setStopping] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const reduceMotion = useReducedMotion();
  const remaining = total > done ? total - done : 0;

  async function handleCancel() {
    if (stopping) return;
    setConfirmOpen(false);
    setStopping(true);
    try {
      await onCancel();
    } finally {
      // Deliberately not reset on success: the card unmounts when the draft
      // leaves `generating`, and flipping the label back to "stop" in the gap
      // before that would read as though the click didn't take.
      setStopping(false);
    }
  }

  /**
   * ⚠️ RIGHT-ALIGNED, WITH THE REST OF THE FOOTER (owner call 2026-09-21). `mr-auto` shoved
   * it to the far left of a `justify-end` bar, so the one strip of this screen that is
   * always visible had a card marooned at one edge and the controls at the other, with a
   * lake of empty bar between them. Nothing separates the progress from the button it is
   * blocking, so they belong in the same group.
   */
  return (
    <div className="relative min-w-0">
      {/* The composer's working ring (ChatInput, ComposerPill): the same rotating
          brand glow, masked to a ~1.5px band so it traces the edge instead of
          washing the card. Its colours are the --glow-* tokens, which flip with
          the theme in CSS. Frozen under reduced motion; the spinner still turns. */}
      {/**
        * ⚠️ THE RADIUS BELONGS ON THE MASKED ELEMENT, NOT ONLY ON THE GLOW INSIDE IT. The
        * mask subtracts this div's own content box from its padding box, and a div with no
        * radius has SQUARE boxes — so the hole had square corners while the glow inside was
        * rounded, and the four corners were the one place with glow missing and nothing
        * subtracted. The ring drew as four disconnected edges. ChatInput's ring has always
        * set the radius here; this one set it one level in.
        *
        * Inset and padding are the same 1.5px, so the band is even and its inner edge lands
        * exactly on the card's own rounded edge.
        */}
      <div
        className="absolute -inset-[1.5px] p-[1.5px] pointer-events-none"
        aria-hidden="true"
        style={{
          borderRadius: "calc(0.75rem + 1.5px)",
          WebkitMask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
          WebkitMaskComposite: "xor",
          maskComposite: "exclude",
        }}
      >
        <GlowEffect
          colors={GLOW_COLORS}
          mode={reduceMotion ? "static" : "rotate"}
          blur="none"
          duration={5}
          style={{ borderRadius: "calc(0.75rem + 1.5px)" }}
        />
      </div>
      <div className="relative flex items-center gap-3 rounded-xl border border-transparent bg-raised px-3.5 py-2 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.18)]">
        <span className="w-4 h-4 rounded-full border-2 border-plum/25 border-t-plum animate-spin shrink-0" />
        <div className="min-w-0">
          <p className="text-[12px] font-medium text-ink flex items-baseline gap-2">
            <span>{stopping ? "Stopping…" : "Generating creatives…"}</span>
            {!stopping && total > 0 && (
              <span className="text-slate font-normal tabular-nums">{done} of {total} done</span>
            )}
          </p>
          <p className="text-[11px] text-slate truncate">
            {stopping
              ? "Finishing the ad in progress, then stopping."
              : "Editing is locked until your ads finish building."}
          </p>
        </div>
        {onViewAds && (
          <button
            type="button"
            onClick={onViewAds}
            className="shrink-0 px-2.5 py-1.5 rounded-lg bg-plum/10 text-plum text-[12px] font-medium hover:bg-plum/15 transition-colors whitespace-nowrap"
          >
            View ads
          </button>
        )}
        {onCancel && (
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            disabled={stopping}
            aria-label="Stop generating ads"
            className="shrink-0 w-7 h-7 grid place-items-center rounded-lg text-slate hover:text-ink hover:bg-slate/10 disabled:opacity-40 disabled:hover:bg-transparent transition-colors"
          >
            <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" aria-hidden="true">
              <rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor" />
            </svg>
          </button>
        )}
      </div>
      <StopGeneratingModal
        isOpen={confirmOpen}
        remaining={remaining}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleCancel}
      />
    </div>
  );
}

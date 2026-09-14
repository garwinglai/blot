"use client";

import { useState } from "react";
import { useReducedMotion } from "motion/react";
import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";

/**
 * Floats bottom-right, just above the wizard footer, on every plan surface
 * (Campaign / Ad sets / Ads / Review) while the creative batch is still
 * generating. It sits over the content instead of at the top of a page so it
 * stays visible wherever the user has scrolled — the inline banner it replaced
 * scrolled away and the user lost track of the build.
 *
 * Editing is locked during this window (a half-built plan shouldn't be edited
 * under the user), so the card says why, and hands off to the Ads page where the
 * creatives are actually landing.
 *
 * The stop square ends the build. It's a square, not an ✕: an ✕ on a floating
 * card reads as "dismiss this card", and dismissing the only progress indicator
 * is the opposite of what the button does. Ads already built are kept.
 */
export default function GeneratingBanner({ onViewAds, onCancel }) {
  const [stopping, setStopping] = useState(false);
  const reduceMotion = useReducedMotion();

  async function handleCancel() {
    if (stopping) return;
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

  return (
    <div className="absolute bottom-full right-4 mb-3 z-20 max-w-[calc(100%-2rem)]">
      {/* The composer's working ring (ChatInput, ComposerPill): the same rotating
          brand glow, masked to a ~1.5px band so it traces the edge instead of
          washing the card. Its colours are the --glow-* tokens, which flip with
          the theme in CSS. Frozen under reduced motion; the spinner still turns. */}
      <div
        className="absolute -inset-[1.5px] p-[2px] pointer-events-none"
        aria-hidden="true"
        style={{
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
      <div className="relative flex items-center gap-3 rounded-xl border border-transparent bg-raised px-3.5 py-2.5 shadow-[0_4px_16px_-4px_rgba(15,23,42,0.18)]">
        <span className="w-4 h-4 rounded-full border-2 border-plum/25 border-t-plum animate-spin shrink-0" />
        <div className="min-w-0">
          <p className="text-[12px] font-medium text-ink">
            {stopping ? "Stopping…" : "Generating creatives…"}
          </p>
          <p className="text-[11px] text-slate">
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
            View Ads
          </button>
        )}
        {onCancel && (
          <button
            type="button"
            onClick={handleCancel}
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
    </div>
  );
}

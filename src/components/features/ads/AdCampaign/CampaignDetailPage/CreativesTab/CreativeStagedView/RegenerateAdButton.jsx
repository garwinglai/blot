"use client";

import { useReducedMotion } from "motion/react";
import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { Button, GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";

/**
 * Redraft the ad, on the ad-title row. The shared ink button inside the chat composer's rotating
 * ring, because this is the one button on the pane that hands the ad to Blot.
 *
 * The ring is the composer's: GlowEffect clipped to a 2px band by a content-box mask, coloured from
 * the --glow-* tokens globals.css sets per theme, so light and dark each get their own ramp with no
 * render-time theme read. It stills under reduced motion and drops while the button is unusable.
 */
export default function RegenerateAdButton({ onClick, disabled = false, loading = false }) {
  const reduceMotion = useReducedMotion();
  return (
    <div className="relative inline-flex">
      {!disabled && !loading && (
        <div
          className="pointer-events-none absolute -inset-[1.5px] rounded-[7.5px] p-[2px]"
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
            style={{ borderRadius: "7.5px" }}
          />
        </div>
      )}
      <Button
        variant="secondary"
        size="sm"
        icon={ArrowPathIcon}
        onClick={onClick}
        disabled={disabled}
        loading={loading}
        aria-busy={loading}
        className="relative"
      >
        {loading ? "Regenerating…" : "Regenerate ad"}
      </Button>
    </div>
  );
}

"use client";

import { useState, useEffect } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";
import { HERO_PROMPTS } from "./heroChatContent";
import HeroChatControls from "./HeroChatControls";

// Matches the platform composer's masked border ring.
const RING_RADIUS = "12px 12px 12px 0";

// Deliberately slow. This sits above the fold next to two moving strips, so the
// line has to read as a slideshow you can ignore, not something asking to be
// watched. One swap every ~7.7s, and the fade itself is long enough that the
// eye registers a dissolve rather than a cut.
const HOLD_MS = 5500;
const FADE_S = 1.1;

// A committed @product / #image reference, styled like the real composer's chip.
// No horizontal margin: the surrounding segments own their spacing, so a chip
// followed by a comma doesn't render "Runners , $100/day".
function MentionChip({ label }) {
  return <span className="rounded bg-slate/25 px-1.5 py-0.5">{label}</span>;
}

// Landing-safe replica of the /home chat composer. It cycles three real asks,
// each one fading in from above and out through the bottom. Decorative — the
// whole card is a single control that opens signup, so it never dead-ends.
export default function HeroChatDemo({ onOpenSignup }) {
  const reduceMotion = useReducedMotion();
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (reduceMotion) return;
    const t = setTimeout(() => setIndex((n) => (n + 1) % HERO_PROMPTS.length), HOLD_MS);
    return () => clearTimeout(t);
  }, [index, reduceMotion]);

  const segments = HERO_PROMPTS[reduceMotion ? 0 : index];

  return (
    <button
      type="button"
      onClick={onOpenSignup}
      aria-label="Sign up to try Blot"
      className="block w-full text-left"
    >
      <div className="relative" aria-hidden="true">
        <div
          className="pointer-events-none absolute -inset-[1.5px] p-[2px]"
          style={{
            borderRadius: RING_RADIUS,
            WebkitMask:
              "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
            WebkitMaskComposite: "xor",
            maskComposite: "exclude",
          }}
        >
          <GlowEffect
            colors={GLOW_COLORS}
            mode="rotate"
            blur="none"
            duration={5}
            style={{ borderRadius: RING_RADIUS }}
          />
        </div>

        <div
          className="relative border border-slate/50 bg-coal px-5 pt-4 pb-3 shadow-xl shadow-ink/10"
          style={{ borderRadius: RING_RADIUS }}
        >
          {/* min-h holds two lines so the card never resizes between a short
              ask and one that wraps. */}
          <div className="min-h-[52px] text-[15px] leading-relaxed text-cream">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={index}
                className="block"
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 10 }}
                transition={{ duration: FADE_S, ease: "easeInOut" }}
              >
                {segments.map((seg, i) =>
                  seg.mention ? (
                    <MentionChip key={i} label={seg.mention} />
                  ) : (
                    <span key={i}>{seg.text}</span>
                  )
                )}
                <span className="ml-px inline-block w-px text-cream/70">|</span>
              </motion.span>
            </AnimatePresence>
          </div>

          <HeroChatControls />
        </div>
      </div>
    </button>
  );
}

"use client";

import { useCallback, useRef, useState } from "react";
import { motion } from "framer-motion";
import { AGENCY_LEVEL } from "@/content/landing-v2";
import AgencyLevelVisual from "./AgencyLevelVisual";
import useAutoRotate from "../useAutoRotate";
import usePrefersReducedMotion from "../usePrefersReducedMotion";

/**
 * The trust band. Four mechanisms on the left, the selected one explained on the
 * right — a list you drive rather than an accordion that pushes the page around
 * under your thumb.
 *
 * Tabs, not radios. Clicking changes what is displayed and records no choice,
 * so `role="tab"` is what a screen reader should announce.
 *
 * It advances on its own so visitors see that the left column does something.
 * The step numbers matter: the four rows are stages in order.
 *
 * ⚠️ All four cards stay mounted, stacked in one grid cell. The cell is as tall
 * as the tallest card, so nothing below moves on a tab change, and each card is
 * `self-start` at its natural height, so none is padded. A fixed height pads the
 * short cards, and animating to the active card's height shifts the page. None
 * of the cards run timers, and the swap is a crossfade.
 */
// Milliseconds each row holds. A reading budget for a one-sentence card.
const DWELL_MS = 4400;

export default function AgencyLevel() {
  const { title, subhead, options } = AGENCY_LEVEL;
  const [active, setActive] = useState(0);
  // Bumped by every manual pick so the dwell re-arms and a deliberate choice
  // gets a full turn rather than the remainder of the tick it interrupted.
  const [nudge, setNudge] = useState(0);
  const sectionRef = useRef(null);
  const reduced = usePrefersReducedMotion();

  const { hold, release } = useAutoRotate(
    sectionRef,
    useCallback(() => setActive((i) => (i + 1) % options.length), [options.length]),
    nudge,
    DWELL_MS,
  );

  const select = (i) => {
    setActive(i);
    setNudge((n) => n + 1);
  };

  return (
    // ⚠️ pointerType and :focus-visible guards. A phone tap synthesises
    // mouseenter and never sends the matching leave, which would latch the hold
    // on and stop the rotation for the rest of the visit.
    <section
      ref={sectionRef}
      onPointerEnter={(e) => { if (e.pointerType === "mouse") hold(); }}
      onPointerLeave={(e) => { if (e.pointerType === "mouse") release(); }}
      onFocus={(e) => { if (e.target.matches?.(":focus-visible")) hold(); }}
      onBlur={release}
      className="relative z-20 bg-paper px-6 py-16 md:py-24"
    >
      <div className="mx-auto w-full max-w-5xl">
        <h2 className="text-center text-[26px] font-bold leading-tight tracking-tight text-ink md:text-4xl">
          {title}
        </h2>
        {/* max-w-lg, not max-w-xl: at 17px the line is ~480px, and a measure only
            slightly wider than the text leaves it looking like it failed to fill
            rather than like it was set. */}
        <p className="mx-auto mt-3 max-w-lg text-balance text-center text-[15px] leading-snug text-ink/70 md:mt-4 md:text-[17px]">
          {subhead}
        </p>

        <div className="mt-10 grid gap-6 md:mt-14 md:grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)] md:gap-10">
          <div role="tablist" aria-label="How Blot was built" className="flex flex-col gap-1">
            {options.map((opt, i) => {
              const isActive = i === active;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => select(i)}
                  className={`group relative w-full rounded-xl px-4 py-3.5 text-left text-[15px] font-medium transition-colors md:text-[17px] ${
                    isActive ? "text-ink" : "text-slate hover:text-ink"
                  }`}
                >
                  {/* One shared layoutId so the selected plate SLIDES down the
                      list instead of blinking between rows. */}
                  {isActive && (
                    <motion.span
                      layoutId="agency-level-plate"
                      transition={{ type: "spring", stiffness: 420, damping: 36 }}
                      className="absolute inset-0 rounded-xl bg-card shadow-sm shadow-ink/[0.07] ring-1 ring-ink/[0.06]"
                    />
                  )}
                  {/* An inactive row gets a plate on hover, so it reads as a button. */}
                  {!isActive && (
                    <span className="absolute inset-0 rounded-xl bg-ink/[0.04] opacity-0 transition-opacity group-hover:opacity-100" />
                  )}
                  <span className="relative flex items-baseline gap-3">
                    {/* The step number. Tabular figures so 01-04 sit in the same
                        column and the labels line up down the list. */}
                    <span
                      className={`shrink-0 font-mono text-[12px] tabular-nums transition-colors ${
                        isActive ? "text-plum" : "text-silver"
                      }`}
                    >
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    {opt.label}
                  </span>

                </button>
              );
            })}
          </div>

          {/* ⚠️ All four are mounted and stacked in one grid cell, so its height
              is always the tallest card's. Only the active one is opaque. */}
          <div className="grid">
            {options.map((opt, i) => (
              <motion.div
                key={opt.id}
                // ⚠️ aria-hidden and pointer-events, because opacity hides only
                // pixels. A transparent card is still in the accessibility tree
                // and still swallows clicks meant for the one behind it.
                aria-hidden={i !== active}
                initial={false}
                animate={{ opacity: i === active ? 1 : 0, y: i === active ? 0 : 8 }}
                transition={{ duration: reduced ? 0 : 0.24, ease: "easeOut" }}
                className="col-start-1 row-start-1 self-start"
                style={{ pointerEvents: i === active ? "auto" : "none" }}
              >
                <AgencyLevelVisual visual={opt.visual} />
              </motion.div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

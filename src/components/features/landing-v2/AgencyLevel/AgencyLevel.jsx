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
 * ⚠️ TABS, NOT RADIOS. These look like a radio group and behave like one, but
 * they carry `role="tab"` because nothing is being submitted: clicking changes
 * what is displayed, it does not record a choice. A screen reader announcing
 * "radio button, not checked" would promise a form that never arrives.
 *
 * ⚠️ IT ADVANCES ON ITS OWN, AND THAT IS THE FIX FOR THE SECTION READING AS
 * DEAD. Four plain rows with no chevron, no number and hover that only changed a
 * text colour gave a visitor no reason to believe the left column did anything —
 * so three of the four cards were never seen by anyone who did not happen to
 * click. Advancing demonstrates the control instead of advertising it, and the
 * section stops being the one still thing after a Showcase that moves.
 *
 * ⚠️ 5200ms, MUCH SLOWER THAN THE SHOWCASE'S 2500. These cards are read — a
 * landing page audit, a filled brand kit — where the Showcase's are watched. The
 * dwell is a reading budget, not a rhythm.
 *
 * ⚠️ NO PROGRESS LINE UNDER THE ACTIVE ROW. One was built: a plum bar filling
 * over the 5.2s, on the theory that a list which advances with nothing showing
 * why reads as glitching. It was removed. The moving plate and the sliding
 * numbers already say the list is running, and a filling bar next to them was a
 * third thing animating in a band whose cards are meant to be read. If it comes
 * back, the CSS keyframe it needs went with it (globals.css) and its duration
 * has to be kept in step with DWELL_MS by hand.
 *
 * ⚠️ THE NUMBERS ARE NOT DECORATION. The four rows are stages in order: it
 * learns you, it writes you down, it keeps current, it compounds. As a flat list
 * that sequence was invisible, and a reader who starts at row three gets the
 * argument out of order.
 *
 * ⚠️ THE RIGHT COLUMN RESERVES THE TALLEST CARD'S HEIGHT WITHOUT PADDING ANY
 * CARD TO IT, AND THAT COMBINATION IS THE WHOLE POINT. Three attempts got one
 * half or the other:
 *
 *   A hand-measured fixed height (372/330/312, then three more sets of numbers)
 *   held the page still, but every card was stretched to the tallest one's size
 *   and the short ones carried 150px of dead space. It also needed re-measuring
 *   across ten viewport widths after any edit.
 *
 *   A ResizeObserver animating the wrapper to the active card's height fitted
 *   every card exactly, and dragged the entire page below it up and down on
 *   every tab change and every auto-advance.
 *
 * Stacking all four in ONE grid cell gets both. The cell is as tall as its
 * tallest child, so nothing below it ever moves; each card is `self-start` at
 * its own natural height, so nothing is padded. And the browser does the
 * measuring, which means no magic numbers to re-derive when a card gains a line.
 *
 * ⚠️ THE COST IS FOUR CARDS IN THE DOM INSTEAD OF ONE, PAID KNOWINGLY. It buys
 * the stable height, and it also means switching tabs never flashes an unloaded
 * image. None of the four run timers, so there is no background work.
 *
 * ⚠️ THE SWAP IS A CROSSFADE NOW, NOT AnimatePresence's wait-then-enter. With
 * every card permanently mounted there is nothing to wait for, and a card
 * leaving while its replacement arrives over the same footprint reads as one
 * object changing rather than two objects taking turns.
 */
// Milliseconds each row holds. It was 5200 — a reading budget, set when three of
// the four cards were a paragraph. They are pictures now and the longest of them
// is one sentence, so the budget came down with the words. Still well above the
// Showcase's 2500: those cards are watched, these are still read a little.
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
    // Same pointerType and :focus-visible guards as the Showcase, and for the
    // same reason: a phone tap synthesises mouseenter and never sends the
    // matching leave, which would latch the hold on and kill the rotation for
    // the rest of the visit.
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
                  {/* ⚠️ AN INACTIVE ROW GETS A PLATE ON HOVER. Without one the
                      only hover feedback was a text colour shift, which is not
                      enough to say "this is a button" to someone scanning. */}
                  {!isActive && (
                    <span className="absolute inset-0 rounded-xl bg-ink/[0.04] opacity-0 transition-opacity group-hover:opacity-100" />
                  )}
                  <span className="relative flex items-baseline gap-3">
                    {/* The step number, replacing a 6px dot that said nothing.
                        Tabular figures so 01-04 sit in the same column and the
                        labels line up down the list. */}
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

          {/* ⚠️ ALL FOUR ARE MOUNTED AND STACKED IN ONE GRID CELL. Only the
              active one is opaque; the other three still occupy the cell, so its
              height is always the height of the TALLEST card and the page below
              never moves. The visible card keeps its own natural height at the
              top of that cell, so the spare space is section background rather
              than padding inside a card. */}
          <div className="grid">
            {options.map((opt, i) => (
              <motion.div
                key={opt.id}
                // ⚠️ aria-hidden AND pointer-events, BECAUSE opacity HIDES
                // NOTHING BUT PIXELS. A transparent card is still in the
                // accessibility tree and still swallows clicks meant for the
                // one behind it.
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

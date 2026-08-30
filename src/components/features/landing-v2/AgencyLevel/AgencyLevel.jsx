"use client";

import { useCallback, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AGENCY_LEVEL } from "@/content/landing-v2";
import AgencyLevelVisual from "./AgencyLevelVisual";
import useAutoRotate from "../useAutoRotate";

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
 * ⚠️ THE RIGHT COLUMN IS HEIGHT-FIXED FROM md, and the numbers are measured, not
 * chosen. Letting the box size to each option means the whole page below jumps
 * every time someone clicks. Measured content heights:
 *
 *   768   275 / 296 / 203 / 234  → reserve 302
 *   1024  275 / 296 / 181 / 234  → reserve 302
 *   1280  275 / 296 / 181 / 234  → reserve 302
 *
 * ⚠️ 1024 AND 1280 AGREE, AND THAT IS LOAD-BEARING. The market card sized its ad
 * thumbnails by aspect ratio, so they grew with the column and that card came
 * out at 391 against 398 across those two widths — a reserve chasing a height
 * that was itself a function of width. Their height is fixed now
 * (CurrentVisual), so everything from lg up is one number.
 *
 * ⚠️ IT IS ONE VALUE AGAIN, AND THAT IS EARNED RATHER THAN LUCKY. It needed an
 * lg step while the cards were paragraphs of prose, which wrap to more rows in a
 * narrower column. They are structured now — a phone frame, a tab pane, two
 * columns of short lines — and structure does not reflow the way a paragraph
 * does. Only the files card still differs across widths (203 at 768, 181 above),
 * and it is not the tallest, so nothing about it reaches the reserve.
 *
 * It was a single 300 while all four visuals were the same four-row table. The
 * moment they became four different objects that stopped holding, and the
 * playbooks card pushed the page down on every visit to its tab.
 *
 * ⚠️ RE-MEASURE IF A VISUAL GAINS A ROW. There is no runtime guard: too small and
 * the page jumps, too large and three tabs sit over a pool of blank space. Below
 * md the detail stacks under the list with nothing after it to shove, so it flows
 * and none of this applies.
 */
// Milliseconds each row holds. Deliberately double the Showcase's dwell: those
// cards are watched, these are read.
const DWELL_MS = 5200;

export default function AgencyLevel() {
  const { title, subhead, options } = AGENCY_LEVEL;
  const [active, setActive] = useState(0);
  // Bumped by every manual pick so the dwell re-arms and a deliberate choice
  // gets a full turn rather than the remainder of the tick it interrupted.
  const [nudge, setNudge] = useState(0);
  const sectionRef = useRef(null);
  const option = options[active];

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

          <div className="h-[372px] sm:h-[330px] md:h-[312px]">
            <AnimatePresence mode="wait">
              <motion.div
                key={option.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.24, ease: "easeOut" }}
                // ⚠️ h-full, OR THE FIXED HEIGHT ABOVE DOES NOTHING. The sized
                // box is the grandparent; this animated div sits between it and
                // the card, and without a height of its own it collapses to its
                // content and the card sizes to itself again. Every link in the
                // chain has to carry the height.
                className="h-full"
              >
                {/* ⚠️ THE VISUAL IS THE WHOLE COLUMN NOW. A sentence used to sit
                    above it describing what the card shows, which meant every
                    row said its point twice in one eyeful — once in our voice,
                    once in Blot's inside the card. The card kept the better
                    half. */}
                <AgencyLevelVisual visual={option.visual} />
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}

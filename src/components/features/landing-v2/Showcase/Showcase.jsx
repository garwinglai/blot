"use client";

import { useCallback, useRef, useState } from "react";
import { motion } from "framer-motion";
import { SHOWCASE_SCENES } from "@/content/showcase";
import ShowcaseHeader from "./ShowcaseHeader";
import ShowcaseTabs from "./ShowcaseTabs";
import ShowcaseFrame from "./ShowcaseFrame";
import ShowcaseArrows from "./ShowcaseArrows";
import useAutoRotate from "../useAutoRotate";
import { playbackDurationMs } from "./useChatPlayback";

const COUNT = SHOWCASE_SCENES.length;
// Past this many pixels of drag, let go and it advances. 56px is far enough that
// a vertical page scroll that wanders sideways doesn't trip it, and short enough
// that a deliberate flick never fails to.
const SWIPE_PX = 56;

/**
 * One section doing three jobs, in three bands, in this order:
 *
 *   header    → what this is       (one question, and nothing else)
 *   tabs      → which role         (three an agency would bill for)
 *   frame     → how it actually works (the real workspace, real asks)
 *
 * ⚠️ The order is the design: each band hands the next one its context, the
 * header says what Blot knows, the tab names the job, the frame shows it
 * being done. If something needs saying here, say it in the frame where it is
 * being done, not in a sentence above the control that does it.
 *
 * ⚠️ It autoplays. The dwell is derived, not a constant: each tab holds for
 * its own chat's runtime plus a beat, so the slide never moves mid-sentence
 * and no number has to be kept in step by hand across scenes. See
 * useAutoRotate for the cases that stop the clock entirely.
 *
 * ⚠️ Manual navigation restarts the clock rather than stopping it. Every path
 * in (tab, arrow, swipe, arrow key) goes through `go` or `select`, both of
 * which bump `nudge` and re-arm the interval, so a deliberate pick gets a
 * whole turn on screen instead of whatever was left on the tick it landed in.
 */
// How long a finished reply holds before the next role takes over. The chat
// stopping and the tab changing in the same instant reads as the section cutting
// away; a beat of stillness reads as an answer that landed.
const HOLD_AFTER_REPLY_MS = 1000;

export default function Showcase() {
  const [active, setActive] = useState(0);
  const scene = SHOWCASE_SCENES[active];

  // Every manual navigation bumps this, and useAutoRotate re-arms on it.
  const [nudge, setNudge] = useState(0);
  const sectionRef = useRef(null);

  const go = useCallback((step) => {
    setActive((i) => (i + step + COUNT) % COUNT);
    setNudge((n) => n + 1);
  }, []);

  const select = useCallback((i) => {
    setActive(i);
    setNudge((n) => n + 1);
  }, []);

  // `go(1)` is passed unwrapped so the timer's own advance does not bump
  // nudge, since a tick re-arming the interval it runs inside would loop.
  //
  // ⚠️ The dwell is this scene's own length plus a beat, not a fixed constant:
  // a constant long enough for the longest scene leaves every shorter one
  // sitting finished and still, and a reply that ever outgrew it would get cut
  // off mid-sentence. useAutoRotate re-arms whenever intervalMs changes, so
  // moving to a scene with a different reply length restarts the clock at the
  // new duration.
  const dwellMs = playbackDurationMs(scene) + HOLD_AFTER_REPLY_MS;

  const { hold, release } = useAutoRotate(
    sectionRef,
    useCallback(() => setActive((i) => (i + 1) % COUNT), []),
    nudge,
    dwellMs,
  );

  // Arrow keys work once any tab has focus, which is where a keyboard user
  // lands. The events bubble up from the tab buttons, so no roving tabindex and
  // no focus trap is needed for the common case.
  const onKeyDown = (e) => {
    if (e.key === "ArrowRight") { e.preventDefault(); go(1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
  };

  return (
    // ⚠️ Pointer events with a pointerType guard, not onMouseEnter/onMouseLeave.
    // A phone tap synthesises mouseover/mouseenter and never sends mouseleave,
    // so plain mouse handlers would latch the hold on at the first touch and
    // auto-rotation would never resume.
    //
    // ⚠️ onFocus is guarded by :focus-visible for the same reason: tapping a
    // button focuses it on most mobile browsers, the same latch through a
    // different door. focus-visible is true for keyboard focus, false for a tap.
    <section
      id="showcase"
      ref={sectionRef}
      onKeyDown={onKeyDown}
      onPointerEnter={(e) => { if (e.pointerType === "mouse") hold(); }}
      onPointerLeave={(e) => { if (e.pointerType === "mouse") release(); }}
      onFocus={(e) => { if (e.target.matches?.(":focus-visible")) hold(); }}
      onBlur={release}
      className="relative z-20 bg-paper px-6 py-14 md:py-28"
    >
      <div className="mx-auto w-full max-w-5xl">
        {/* The header carries its own bottom margin, so the rhythm below it
            starts at the tabs. */}
        <ShowcaseHeader />

        {/* No per-role caption line between the tabs and the frame: the frame
            directly below already shows each role doing its job, and a sentence
            describing what the reader is about to watch only delays them. The
            copy still exists in showcase.js as `scene.headline`, unrendered, if
            one is ever wanted back.

            The margin lives on this wrapper rather than on ShowcaseTabs itself,
            since that component's root is `flex-1` inside a row on phones, and
            margin on a flex child is the kind of thing that gets debugged
            twice. */}
        <div className="mb-6 md:mb-8">
          <ShowcaseTabs scenes={SHOWCASE_SCENES} active={active} onSelect={select} />
        </div>

        {/* Arrows flank the frame and take part in the same row, so they line up
            with the middle of the thing they move. gap-3 on a desktop only —
            below md that pair is not rendered and the overlay pair takes over,
            positioned against this container's box. */}
        <div className="relative flex items-stretch md:gap-3">
          <ShowcaseArrows dir="prev" onClick={() => go(-1)} label="Previous example" className="hidden h-10 w-10 self-center text-slate ring-1 ring-ink/10 hover:bg-ink/[0.04] hover:text-ink md:grid" />

          {/* Drag to advance. The constraints are zero-width, so the frame springs
              back rather than travelling — this is a gesture handler wearing a
              drag's clothes, not a rail. Nothing inside is draggable itself, so
              there is nothing for it to fight with. */}
          <motion.div
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.08}
            dragMomentum={false}
            onDragStart={hold}
            onDragEnd={(_, info) => {
              // Release first: `go` bumps nudge, and the interval must be free to
              // re-arm on it. A touch reader gets no mouseleave, so without this
              // the rotation would stay held for the rest of the visit.
              release();
              if (info.offset.x < -SWIPE_PX) go(1);
              else if (info.offset.x > SWIPE_PX) go(-1);
            }}
            className="min-w-0 flex-1 touch-pan-y"
          >
            <ShowcaseFrame scene={scene} />
          </motion.div>

          <ShowcaseArrows dir="next" onClick={() => go(1)} label="Next example" className="hidden h-10 w-10 self-center text-slate ring-1 ring-ink/10 hover:bg-ink/[0.04] hover:text-ink md:grid" />

          {/* No floating arrow pair on a phone: the frame is a tall stack there
              (chat above, panel below), so a button centered on the frame's
              midpoint would sit on top of its content rather than a neutral
              edge. The tab rail above and drag-to-swipe on the frame cover
              navigation without it. */}
        </div>
      </div>
    </section>
  );
}

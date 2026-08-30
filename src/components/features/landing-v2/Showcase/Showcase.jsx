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
 *   header    → WHAT THIS IS           (one question, and nothing else)
 *   tabs      → WHICH ROLE              (three an agency would bill for)
 *   frame     → HOW it actually works   (the real workspace, real asks)
 *
 * ⚠️ THE ORDER IS THE DESIGN. A reader arrives knowing nothing, and each band
 * hands the next one its context: the header says what Blot knows and that you
 * choose how much of it to use, the tab names the job, the frame shows it being
 * done. Reordering these leaves the frame arriving before there is any reason to
 * care what is in it.
 *
 * ⚠️ THERE IS NO EXPLANATORY PROSE LEFT IN THIS SECTION AT ALL, and that is the
 * end of a long subtraction. It once had two bands of it — a stanza above the
 * rail and a per-role line below — so a reader had to carry the first across a
 * row of buttons to reach the second. Both are gone. What is left is a question,
 * three roles, and the workspace answering it, which is the fewest moving parts
 * this section has ever had.
 *
 * If something needs saying here, say it in the frame where it is being done,
 * not in a sentence above the control that does it.
 *
 * ⚠️ THERE IS NO FOURTH BAND ANY MORE. Who each scene belongs to used to sit in
 * an attribution strip under the frame, alongside the arrows. Both moved: the
 * identity into the chat where the person is actually speaking, the arrows onto
 * the edges they push from. What is left is three bands instead of five, which
 * is most of why this now fits a phone screen.
 *
 * ⚠️ IT AUTOPLAYS, and the comment here used to argue the opposite: that this is
 * the most reading-heavy section on the page, so a slide that moves on its own
 * takes it away mid-sentence. That objection was answered rather than overruled,
 * but the answer used to be a constant — and the constant quoted here said 4500
 * while useAutoRotate's said 2500, which is exactly how a hand-tuned pair of
 * numbers rots.
 *
 * The dwell is now DERIVED: each tab holds for its own chat's runtime plus a
 * beat, so the slide never moves mid-sentence because the sentence is always
 * over first, and no number has to be kept in step by hand. What it buys is that
 * a reader who never touches a tab still learns there are four roles, which is
 * the thing the section exists to say. See useAutoRotate for the three cases
 * that stop the clock entirely.
 *
 * ⚠️ MANUAL NAVIGATION RESTARTS THE CLOCK rather than stopping it. Every path in
 * — tab, arrow, swipe, arrow key — goes through `go` or `select`, and both bump
 * `nudge`, which re-arms the interval. A deliberate pick therefore gets a whole
 * turn on screen instead of the two-tenths left on the tick it landed in.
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

  // `go(1)` is passed unwrapped so the timer's own advance does NOT bump nudge —
  // a tick re-arming the interval it is running inside would be a loop that
  // restarts its own clock.
  // ⚠️ THE DWELL IS THIS SCENE'S OWN LENGTH PLUS A BEAT, NOT A CONSTANT. A fixed
  // interval has to be long enough for the LONGEST scene, which means every
  // shorter one sits finished and still for the difference — and if a reply ever
  // outgrew the constant, the rail would cut Blot off mid-sentence with nothing
  // to catch it. Asking the playback how long it takes makes both impossible:
  // every scene gets exactly its own runtime, and a longer reply simply holds
  // the tab longer.
  //
  // useAutoRotate re-arms whenever intervalMs changes, so moving to a scene with
  // a different reply length restarts the clock at the new duration rather than
  // finishing the previous scene's tick.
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
    // ⚠️ POINTER EVENTS WITH A pointerType GUARD, NOT onMouseEnter/onMouseLeave.
    // A phone tap synthesises mouseover and mouseenter and then never sends
    // mouseleave, so the plain mouse handlers latched the hold on at the first
    // touch and auto-rotation never resumed. Asking the pointer what it is keeps
    // the hold working for mice and hybrid devices and skips it for touch, where
    // there is no cursor to protect from a slide moving under it.
    //
    // ⚠️ onFocus IS GUARDED BY :focus-visible for the same reason: tapping a
    // button focuses it on most mobile browsers, which is the same latch through
    // a different door. focus-visible is true for keyboard focus and false for a
    // tap, which is exactly the distinction that matters here.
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
        {/* ⚠️ THE OLD SINGLE HEADING IS GONE. It read "See how others are using
            Blot", which framed this section as social proof — other people, over
            there, doing something. The two-column header says the thing the
            section is actually for: the SAME workspace runs either way round,
            and you pick which. Social proof moved up the page to FOR_OWNERS,
            where it is people talking instead of a heading claiming they exist.

            The header carries its own bottom margin, so the rhythm below it
            starts at the tabs. */}
        <ShowcaseHeader />

        {/* ⚠️ THE PER-ROLE LINE UNDER THIS RAIL IS GONE. It ran one sentence per
            role — "Blot plans the campaign, you approve it" and so on — swapping
            on a 42px reserved row between the tabs and the frame. It went out
            when the header still carried three lines of its own, which made the
            band read as explanation, then a control, then more explanation, with
            the reader asked to hold a sentence in mind across a row of buttons.

            The header has since lost its prose too, so the argument that removed
            this one no longer applies on its face. It stays out anyway: the
            frame directly below already shows each role doing its job, and a
            sentence describing what the reader is about to watch is the kind of
            caption that only ever delays them.

            The copy is still in showcase.js as `scene.headline`, unrendered and
            marked, if a per-role line is ever wanted back.

            The margin moved here from that block. It has to live on a wrapper
            rather than on ShowcaseTabs itself — that component's root is
            `flex-1` inside a row on phones, and margin on a flex child is the
            kind of thing that gets debugged twice. */}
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

          {/* ⚠️ THE PHONE ARROW PAIR IS GONE. Two floating buttons sat at
              `top-1/2` of the frame, and on a phone the frame is a TALL stack —
              chat above, panel below — so the midpoint is not a neutral edge, it
              is the middle of the campaign plan. They landed on the OBJECTIVE
              row and the ad-set list, which is the content the section exists to
              show.

              Nothing is lost: the tab rail is 60px above and now fits three
              roles without scrolling, and the frame is still drag-to-swipe. The
              arrows were a third way to do what two better affordances already
              did, bought at the price of covering the thing being navigated. */}
        </div>
      </div>
    </section>
  );
}

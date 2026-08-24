"use client";

import { useCallback, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { SHOWCASE_SCENES } from "@/content/showcase";
import ShowcaseTabs from "./ShowcaseTabs";
import ShowcaseFrame from "./ShowcaseFrame";
import ShowcaseArrows from "./ShowcaseArrows";

const COUNT = SHOWCASE_SCENES.length;
// Past this many pixels of drag, let go and it advances. 56px is far enough that
// a vertical page scroll that wanders sideways doesn't trip it, and short enough
// that a deliberate flick never fails to.
const SWIPE_PX = 56;

/**
 * One section doing three jobs, in three bands, in this order:
 *
 *   tabs      → WHAT Blot does          (and that there are four of them)
 *   headline  → WHAT THE READER GETS    (the value, in plain words)
 *   frame     → HOW it actually works   (the real workspace, real asks)
 *
 * ⚠️ THE ORDER IS THE DESIGN. A reader arrives knowing nothing, and each band
 * hands the next one its context: the tab names the job, the headline says why
 * anyone would want it, the frame shows it being done. Reordering these leaves
 * the frame arriving before there is any reason to care what is in it.
 *
 * ⚠️ THERE IS NO FOURTH BAND ANY MORE. Who each scene belongs to used to sit in
 * an attribution strip under the frame, alongside the arrows. Both moved: the
 * identity into the chat where the person is actually speaking, the arrows onto
 * the edges they push from. What is left is three bands instead of five, which
 * is most of why this now fits a phone screen.
 *
 * ⚠️ NO AUTOPLAY, ON PURPOSE. This is the most reading-heavy section on the
 * page — a two-turn conversation plus a panel of numbers — and a slide that
 * moves on its own takes it away mid-sentence. The hero already carries three
 * moving strips; the tab bar and the arrows are enough to say there is more.
 */
export default function Showcase() {
  const [active, setActive] = useState(0);
  const scene = SHOWCASE_SCENES[active];

  const go = useCallback((step) => setActive((i) => (i + step + COUNT) % COUNT), []);

  // Arrow keys work once any tab has focus, which is where a keyboard user
  // lands. The events bubble up from the tab buttons, so no roving tabindex and
  // no focus trap is needed for the common case.
  const onKeyDown = (e) => {
    if (e.key === "ArrowRight") { e.preventDefault(); go(1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
  };

  return (
    <section id="showcase" onKeyDown={onKeyDown} className="relative z-20 bg-paper px-6 py-9 md:py-28">
      <div className="mx-auto w-full max-w-5xl">
        {/* Phone rhythm, and it is deliberately TIGHT: 14px title→tabs, 10px
            tabs→description, 12px description→frame. Each came down 2px when the
            tabs became an enclosed control — the track's own padding added 8px
            of section height, and the research scene was the one that pushed
            past a phone screen because of it. Better to pay for it out of the
            gaps, evenly, than to shave the panel that was already the tightest. It was 20/16/16 and read as
            three unrelated things stacked with air between them rather than as
            one block that steps down in weight. Every one of these gaps is also
            section height, and this section has to land inside a phone screen.

            ⚠️ THREE SIZES, ONE SCALE: 22 / 15 / 13 on a phone, 36 / 17 / 13 on a
            desktop. Title, description, tabs — in that order of weight, and the
            order is the point. The description used to sit at 13px against 12px
            tabs, so the value line and the navigation read as the SAME level and
            the eye had no reason to prefer either. It is now clearly the second
            thing on the page and the tabs are clearly the third.

            22px on a phone is also a measurement, not a shrink: "See how others
            are using Blot" is 29 characters, which at 22px runs ~290px inside
            the 327px a 375px screen leaves, so the heading lands on ONE line. */}
        <h2 className="mb-3.5 text-center text-[22px] font-bold leading-tight tracking-tight text-ink md:mb-7 md:text-4xl">
          See how others are using Blot
        </h2>

        <ShowcaseTabs scenes={SHOWCASE_SCENES} active={active} onSelect={setActive} />

        {/* ⚠️ ink/70, NOT slate. Slate (#7d8791) is the colour this page uses for
            metadata — timestamps, counts, captions — and this line is the value
            proposition for whichever job the reader just picked. It was reading
            as a footnote under the tabs. ink/70 keeps it below the title without
            filing it with the small print.

            ⚠️ THE BOX IS SIZED TO THE TALLEST DESCRIPTION, NOT THE CURRENT ONE,
            so the frame never shifts when a one-line description follows a
            two-line one. 42px is two 21px rows on a phone; 48px is two 23px rows
            from md up, which is what the two scenes that hold their break at
            every width need. Re-measure both if the type size moves. */}
        <div className="mb-3 mt-2.5 flex h-[42px] items-center justify-center md:mb-6 md:mt-5 md:h-[48px]">
          <AnimatePresence mode="wait">
            <motion.p
              key={scene.key}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              className="max-w-2xl text-center text-[15px] leading-snug text-ink/70 md:text-[17px]"
            >
              {/* ⚠️ EACH LINE IS ITS OWN BLOCK, so the break is authored rather
                  than left to whatever width the browser happens to have. A
                  `joinOnDesktop` pair flows back inline from md up — the space
                  ships with the line so the two halves do not butt together when
                  they rejoin. */}
              {scene.headline.lines.map((line, i) => (
                <span
                  key={line}
                  className={scene.headline.joinOnDesktop ? "block md:inline" : "block"}
                >
                  {line}
                  {i < scene.headline.lines.length - 1 ? " " : ""}
                </span>
              ))}
            </motion.p>
          </AnimatePresence>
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
            onDragEnd={(_, info) => {
              if (info.offset.x < -SWIPE_PX) go(1);
              else if (info.offset.x > SWIPE_PX) go(-1);
            }}
            className="min-w-0 flex-1 touch-pan-y"
          >
            <ShowcaseFrame scene={scene} />
          </motion.div>

          <ShowcaseArrows dir="next" onClick={() => go(1)} label="Next example" className="hidden h-10 w-10 self-center text-slate ring-1 ring-ink/10 hover:bg-ink/[0.04] hover:text-ink md:grid" />

          {/* ⚠️ THE PHONE PAIR, FLOATING ON THE FRAME. Deliberately faint: a
              solid button parked over a panel of numbers reads as part of the
              panel and covers a slice of it at full strength. paper/55 with a
              blur behind it lets the content stay legible THROUGH the control,
              so the arrow reads as an overlay rather than as a hole punched in
              the screenshot.

              The PLATE is faint and the CHEVRON is not, which is the split that
              matters: the glyph has to survive landing on a terracotta ad or a
              dark street photo, and dropping both to the same opacity made it
              disappear over exactly the busy content it most needs to sit on.

              ⚠️ SIBLINGS OF THE DRAGGABLE, NOT CHILDREN. Nested inside it they
              would fight framer's pointer capture and a tap would start a drag
              instead of firing the click. z-10 puts them above it; the drag
              still works everywhere else on the frame.

              Inset by 6px rather than hung off the edge, so they sit inside the
              frame's rounded corners instead of clipping them. */}
          <ShowcaseArrows
            dir="prev"
            onClick={() => go(-1)}
            label="Previous example"
            className="absolute left-1.5 top-1/2 z-10 h-8 w-8 -translate-y-1/2 bg-paper/55 text-ink/70 shadow-sm ring-1 ring-ink/10 backdrop-blur-sm active:bg-paper/85 md:hidden"
          />
          <ShowcaseArrows
            dir="next"
            onClick={() => go(1)}
            label="Next example"
            className="absolute right-1.5 top-1/2 z-10 h-8 w-8 -translate-y-1/2 bg-paper/55 text-ink/70 shadow-sm ring-1 ring-ink/10 backdrop-blur-sm active:bg-paper/85 md:hidden"
          />
        </div>
      </div>
    </section>
  );
}

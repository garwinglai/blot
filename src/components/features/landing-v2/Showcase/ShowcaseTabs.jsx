"use client";

import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import usePrefersReducedMotion from "../usePrefersReducedMotion";

// The four jobs, as an enclosed segmented control.
//
// It is doing two things at once and both matter: it is the navigation, and it
// is the only place on the page that says what Blot's four surfaces ARE without
// making anyone scroll to find out.
//
// ⚠️ THE TRACK IS THE POINT OF THIS DESIGN. It was four loose buttons with a
// grey pill sliding behind whichever was active — which meant the pill floated
// with nothing to sit in, and four labels spaced across empty paper read as four
// separate links rather than as one control with four positions. Enclosing them
// makes the relationship structural instead of implied: a sunken track holding a
// raised pill says "pick one of these" before a word is read.
//
// The elevation is the app's own surface language, not a new one. `sand` is the
// token for a surface BELOW paper and `card` is the token for one ABOVE it (see
// globals.css), so the track recesses and the active tab lifts out of it. That
// is why this reads as a physical control rather than as a coloured rectangle.
//
// ⚠️ IT IS DELIBERATELY NOT PLUM. A brand-filled active pill was the obvious
// alternative and it is the wrong call here: plum is reserved for approving, and
// the Approve button sits ~300px below this row. Two plum controls in one
// viewport and the one that commits money stops being the loudest thing on
// screen. Neutral navigation, brand-coloured commitment.
//
// ⚠️ FULLY ROUND AT BOTH WIDTHS, because it is one row at both widths again.
// The radius is what separates navigation from content on this page — every
// surface below is rounded-xl/2xl — so the rail stays the roundest thing in the
// section. It was briefly a 2x2 block on phones with a softer radius to suit
// two rows; that fitted four roles but turned the control into the heaviest
// object on the screen, sitting between the title and the thing it navigates.
//
// ⚠️ ONE SCROLLING ROW ON A PHONE. Four labels at 12px need ~530px against the
// 312px a 360px screen has, so roughly two and a half are in view and the rest
// arrive by scrolling. That is a real cost and it was chosen over the 2x2: the
// rail auto-advances every 2.5s and centres whatever is active, so every role
// comes to the reader without being asked for. The off-screen ones are late,
// not hidden.
export default function ShowcaseTabs({ scenes, active, onSelect }) {
  const trackRef = useRef(null);
  const reduced = usePrefersReducedMotion();

  // ⚠️ track.scrollTo, NOT activeEl.scrollIntoView(). scrollIntoView scrolls
  // EVERY scrollable ancestor, so with the rail auto-advancing it would yank the
  // whole page vertically every 2.5s while the reader was trying to read the
  // frame below. Setting scrollLeft on the track alone moves the one axis that
  // needs moving.
  //
  // The maths centres the active tab in the visible track; the browser clamps
  // the result at both ends, so the first and last tabs sit flush instead of
  // leaving a gap.
  useEffect(() => {
    const track = trackRef.current;
    const el = track?.children[active];
    if (!track || !el) return;
    track.scrollTo({
      left: el.offsetLeft - (track.clientWidth - el.clientWidth) / 2,
      behavior: reduced ? "auto" : "smooth",
    });
  }, [active, reduced]);

  return (
    <div className="flex min-w-0 flex-1 justify-center md:flex-none">
      <div
        role="tablist"
        aria-label="Which role"
        // max-w-full + overflow-x-auto stays as the graceful degradation: the
        // three labels fit a 360px screen today, and a longer set in future
        // scrolls inside the track instead of bursting it.
        // ⚠️ inline-GRID WITH EQUAL COLUMNS, NOT A FLEX ROW. Sized to their
        // own content the three tabs came out at three different widths —
        // "Campaign / Strategist" is narrower than "Performance / Analyst" —
        // so the active pill changed size as it slid and the rail read as
        // three unrelated buttons rather than one control with three
        // settings.
        //
        // `inline-grid` keeps the track itself content-width (so it stays
        // centred rather than spanning the section), while `grid-cols-3`
        // makes every column 1fr — which resolves to the widest tab's
        // max-content. All three match, and the pill is one fixed shape
        // travelling between three identical slots.
        // ⚠️ TWO COLUMNS ON A PHONE, FOUR FROM md, and the phone case is why.
        // Four roles on one 360px row is not close: stacked, the widest word is
        // "Performance" at ~72px, so four tabs need ~384px against the 312px
        // available. The track scrolls, so it would not have burst — it would
        // have hidden the fourth tab off the right edge, which is worse than
        // breaking, because nothing tells the reader it is there.
        //
        // 2x2 keeps all four visible with their full titles, which is the thing
        // that was insisted on when three roles were nearly abbreviated to
        // "Campaign / Creative / Performance". Each phone column gets ~156px, so
        // even the two-line labels sit comfortably.
        ref={trackRef}
        // flex + w-full on a phone so the track spans the screen and the row
        // scrolls inside it; inline-grid with four equal columns from md, where
        // all four fit and the pill should travel between identical slots.
        // ⚠️ `showcase-rail` FADES THE TWO EDGES, AND ONLY BELOW md. A scrolling
        // row with a hard edge looks like a row that ends; fading the last 20px
        // says the content continues without spending a chevron on it. It has to
        // live in globals.css rather than inline, because inline styles cannot
        // carry a media query and a mask applied at every width would fade the
        // first and last labels on desktop, where nothing is ever clipped.
        className="showcase-rail flex w-full items-stretch gap-0.5 overflow-x-auto rounded-full bg-sand p-1 ring-1 ring-ink/[0.06] md:inline-grid md:w-auto md:max-w-full md:grid-cols-4"
        style={{ scrollbarWidth: "none" }}
      >
        {scenes.map((scene, i) => {
          const isActive = i === active;
          return (
            <button
              key={scene.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelect(i)}
              className={`relative shrink-0 rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors md:px-4 md:text-[13px] ${
                isActive ? "text-ink" : "text-slate hover:text-ink"
              }`}
            >
              {/* One shared layoutId, so the pill SLIDES between tabs instead of
                  blinking out here and in over there. Inside a track that slide
                  reads as a physical thing moving in a groove, which is most of
                  what makes the control feel considered. */}
              {isActive && (
                <motion.span
                  layoutId="showcase-tab-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 36 }}
                  className="absolute inset-0 rounded-full bg-card shadow-sm shadow-ink/[0.07] ring-1 ring-ink/[0.05]"
                />
              )}
              {/* ⚠️ THE ROLE STACKS ONTO TWO ROWS ON A PHONE rather than being
                  abbreviated. Three full names on one line need ~450px of rail
                  and a 375px screen has 327px; shortening them to "Campaign /
                  Creative / Performance" fit, but dropped "Strategist" and
                  "Analyst" — the words that make these people rather than
                  features, which is the entire reason the tabs are roles.

                  Stacked, the widest word is "Performance" (~72px), so the rail
                  needs ~300px against the 312px a 360px screen has. It costs one
                  row of height and keeps the whole title. */}
              {/* ⚠️ THE WHOLE ROLE ON ONE LINE AT EVERY WIDTH. It used to stack
                  onto two rows below md, because three and then four roles could
                  not fit a phone across one line — the stacking was what kept
                  "Strategist" and "Analyst" instead of abbreviating to "Campaign
                  / Creative / Performance", which throws away the half of each
                  name that says you are hiring a person rather than picking a
                  feature.
                  The rail scrolls now, so width is no longer the constraint that
                  forced the stack, and `scene.tabLines` went with it. */}
              <span className="relative whitespace-nowrap">{scene.tab}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

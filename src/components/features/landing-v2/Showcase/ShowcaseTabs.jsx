"use client";

import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import usePrefersReducedMotion from "../usePrefersReducedMotion";

// The four jobs, as an enclosed segmented control.
//
// It is doing two things at once and both matter: it is the navigation, and it
// is the only place on the page that says what Blot's four surfaces are without
// making anyone scroll to find out.
//
// ⚠️ The track is the point of this design: a sunken track holding a raised
// active pill reads as one control with four positions, where loose buttons
// with a floating pill read as four separate links.
//
// The elevation is the app's own surface language, not a new one. `sand` is the
// token for a surface below paper and `card` is the token for one above it (see
// globals.css), so the track recesses and the active tab lifts out of it.
//
// ⚠️ Deliberately not plum. Plum is reserved for approving (the Approve button
// sits ~300px below this row), so a plum active pill here would compete with
// the control that commits money.
//
// ⚠️ Fully round at both widths, matching the rest of the app's surface
// language: every surface below it is rounded-xl/2xl, so the rail stays the
// roundest thing in the section.
//
// ⚠️ One scrolling row on a phone. Four labels at 12px need ~530px against the
// 312px a 360px screen has, so roughly two and a half are in view and the rest
// arrive by scrolling. The rail auto-advances every 2.5s and centres whatever
// is active, so every role reaches the reader without being asked for.
export default function ShowcaseTabs({ scenes, active, onSelect }) {
  const trackRef = useRef(null);
  const reduced = usePrefersReducedMotion();

  // ⚠️ track.scrollTo, not activeEl.scrollIntoView(). scrollIntoView scrolls
  // every scrollable ancestor, so with the rail auto-advancing it would yank the
  // whole page vertically every 2.5s. Setting scrollLeft on the track alone
  // moves the one axis that needs moving.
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
        // ⚠️ inline-grid with equal columns, not a flex row: sized to their own
        // content the four tabs come out at different widths, so the active
        // pill would change size as it slid. `inline-grid` keeps the track
        // content-width (so it stays centred) while `grid-cols-4` makes every
        // column 1fr, resolving to the widest tab's max-content — the pill is
        // one fixed shape travelling between identical slots.
        ref={trackRef}
        // flex + w-full on a phone so the track spans the screen and the row
        // scrolls inside it; inline-grid with four equal columns from md, where
        // all four fit and the pill travels between identical slots.
        // ⚠️ `showcase-rail` fades the two edges, and only below md. A scrolling
        // row with a hard edge looks like a row that ends; fading the last 20px
        // says the content continues without spending a chevron on it. It lives
        // in globals.css rather than inline because inline styles can't carry a
        // media query, and a mask applied at every width would fade the first
        // and last labels on desktop, where nothing is ever clipped.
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
              {/* One shared layoutId, so the pill slides between tabs instead of
                  blinking out here and in over there, reading as a physical
                  thing moving in a groove. */}
              {isActive && (
                <motion.span
                  layoutId="showcase-tab-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 36 }}
                  className="absolute inset-0 rounded-full bg-card shadow-sm shadow-ink/[0.07] ring-1 ring-ink/[0.05]"
                />
              )}
              {/* Always the whole role on one line, never abbreviated: shortening
                  to "Campaign / Creative / Performance" drops "Strategist" and
                  "Analyst", the words that say you're hiring a person rather
                  than picking a feature. The rail scrolls to make room for it. */}
              <span className="relative whitespace-nowrap">{scene.tab}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

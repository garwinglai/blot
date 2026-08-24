"use client";

import { motion } from "framer-motion";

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
// ⚠️ FULLY ROUND, WHERE EVERY SURFACE BELOW IT IS rounded-xl/2xl. That is a
// deliberate split, not a slip: the radius is what separates navigation from
// content on this page, so the control never reads as another panel.
export default function ShowcaseTabs({ scenes, active, onSelect }) {
  return (
    <div className="flex min-w-0 flex-1 justify-center md:flex-none">
      <div
        role="tablist"
        aria-label="What people use Blot for"
        // max-w-full + the scroll track is the graceful degradation: the four
        // labels fit a 375px screen today, and a longer one in future scrolls
        // inside the track instead of bursting it.
        className="inline-flex max-w-full snap-x snap-mandatory items-center gap-0.5 overflow-x-auto rounded-full bg-sand p-1 ring-1 ring-ink/[0.06]"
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
              className={`relative shrink-0 snap-start whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors md:px-4 ${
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
              <span className="relative">{scene.tab}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

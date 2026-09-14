"use client";

import { useCallback, useState } from "react";

import { FOR_OWNERS } from "@/content/landing-v2";
import OwnerReview from "./OwnerReview";

/**
 * The qualification band, first thing under the fold's logo strip.
 *
 * Two halves, and the order is the argument: three lines that say who this is
 * for, then three people saying it worked for them. Claim, then evidence. The
 * reverse order gives a reader three quotes before they have any reason to
 * think the speakers are anything like them.
 */
export default function ForOwners() {
  const { title, columns, reviews } = FOR_OWNERS;

  // ⚠️ One expanded state for all three cards. Per-card state would let one
  // card grow while the others stay short, breaking the row's alignment.
  const [expanded, setExpanded] = useState(false);

  // Which quotes actually overflow the clamp. The toggle appears on every card
  // or on none, so the row never shows a ragged line of buttons — see the note
  // in OwnerReview.
  const [clampedIds, setClampedIds] = useState(() => new Set());

  // Stable identity: OwnerReview lists this in an effect that also owns a
  // ResizeObserver, so a new function each render would tear down and rebuild
  // three observers on every keystroke of state elsewhere in the section.
  const handleClampChange = useCallback((id, isClamped) => {
    setClampedIds((prev) => {
      if (prev.has(id) === isClamped) return prev;
      const next = new Set(prev);
      if (isClamped) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const toggle = useCallback(() => setExpanded((v) => !v), []);
  const showToggle = clampedIds.size > 0;

  return (
    <section className="relative z-20 bg-paper px-6 py-16 md:py-24">
      <div className="mx-auto w-full max-w-5xl">
        <h2 className="text-center text-[26px] font-bold leading-tight tracking-tight text-ink md:text-4xl">
          {title}
        </h2>

        {/* No numerals: these are three parallel alternatives (a reader is one
            of them, not all three in order), not steps or a ranking. A plum
            rule over each column marks them as peers instead.

            gap-12 and max-w-[17rem] both matter: the gap alone widens the space
            between full-bleed columns without creating the visual pause that
            stops the eye at each column's own edge. */}
        <ol className="mx-auto mt-10 grid max-w-3xl gap-8 md:mt-14 md:max-w-none md:grid-cols-3 md:gap-12">
          {columns.map((col) => (
            <li key={col} className="border-t border-plum/30 pt-4 md:pt-5">
              {/* text-balance rather than authored breaks: these have to read
                  well both stacked on a phone and in a 272px column, and a
                  hand-authored break for every breakpoint is more machinery
                  than the problem deserves. */}
              <p className="max-w-[17rem] text-balance text-[16px] font-medium leading-snug text-ink md:text-[17px]">
                {col}
              </p>
            </li>
          ))}
        </ol>

        <div className="mt-12 grid gap-4 md:mt-16 md:grid-cols-3 md:gap-5">
          {reviews.map((review) => (
            <OwnerReview
              key={review.id}
              review={review}
              expanded={expanded}
              onToggle={showToggle ? toggle : null}
              onClampChange={handleClampChange}
            />
          ))}
        </div>

      </div>

    </section>
  );
}

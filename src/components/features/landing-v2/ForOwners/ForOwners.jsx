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
 *
 * ⚠️ THE COLUMNS ARE NUMBERED. They read as a list of three situations rather
 * than three features, and the numerals are what stop the eye from parsing them
 * as a feature grid — which is what they looked like as three bare lines with
 * icons above them.
 */
export default function ForOwners() {
  const { title, columns, reviews } = FOR_OWNERS;

  // ⚠️ ONE EXPANDED STATE FOR ALL THREE CARDS. Per-card state meant a reader who
  // wanted the full quotes had to click three times, and the row went ragged
  // in between — one card tall, two short, the attributions no longer on a line.
  // Reading three testimonials is one decision, not three, so it is one control
  // repeated rather than three independent ones.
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

        {/* ⚠️ THE NUMERALS ARE GONE, AND THEY WERE ACTIVELY WRONG. 1/2/3 says
            sequence or rank — steps to follow, or a priority order. These are
            three parallel alternatives: a reader is ONE of them, not all three
            in order. Numbering them made the header read as "For founders who
            1. Run their own ads…", which is a list of instructions, not a
            sentence anyone completes about themselves.

            A plum rule over each column does the separating job instead. It
            costs no words, needs no legend, and marks three things as peers
            rather than as a countdown.

            ⚠️ THE GUTTER AND THE MEASURE ARE THE READABILITY FIX. The text used
            to run 324px inside a 341px cell with a 24px gutter, so three columns
            read as one continuous run of words with hairlines of space in it —
            the eye had nothing telling it where one item stopped. gap-12 doubles
            the gutter and max-w-[17rem] stops each column short of its own edge,
            which is what actually creates the pause. Both are needed: widening
            the gap alone just moves the same full-bleed text further apart. */}
        <ol className="mx-auto mt-10 grid max-w-3xl gap-8 md:mt-14 md:max-w-none md:grid-cols-3 md:gap-12">
          {columns.map((col) => (
            <li key={col} className="border-t border-plum/30 pt-4 md:pt-5">
              {/* text-balance rather than authored breaks: three short strings
                  in a 272px measure that also have to work stacked on a phone,
                  and left alone two of them dropped a single word onto a second
                  row. Hand-authoring six breakpoints for that is more machinery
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

"use client";

import { useEffect, useRef } from "react";
import Image from "next/image";
import { FOR_OWNERS } from "@/content/landing-v2";

/**
 * One testimonial. No star row, no company logo.
 *
 * ⚠️ THE PORTRAIT SLOT IS REAL PHOTOS ONLY, AND IT IS EMPTY UNTIL THEY ARRIVE.
 * `review.avatar` renders whatever file it points at; with no `avatar` the
 * caption renders exactly as it did before and nothing shifts. The reason it
 * ships empty rather than filled: the four faces in the Showcase row
 * (ShowcaseAvatar.jsx) are generated, and the comment there draws the line
 * precisely — role and kind of business are true of Blot's users and assert no
 * particular customer, but "a face plus a name plus a testimonial would be a
 * different thing entirely". These cards ARE testimonials, with a specific
 * quoted ROAS number on the first one, so a generated face here is a person who
 * does not exist vouching for a performance claim. Reverse image search is one
 * click. Point `avatar` at real customer photos and it lights up.
 *
 * The attribution sits BELOW the quote, not above it. Above, the eye reads "Solo
 * founder" first and files the card as an ad; below, it reads the words first
 * and then asks who said them, which is the order a quote earns.
 *
 * ⚠️ EXPANDED STATE IS NOT OWNED HERE. All three cards open and close together,
 * from whichever button is clicked — see ForOwners. This one only reports
 * whether ITS text overflows, so the section can decide whether the row needs a
 * toggle at all.
 */
export default function OwnerReview({ review, expanded, onToggle, onClampChange }) {
  const quoteRef = useRef(null);
  const expandedRef = useRef(false);
  expandedRef.current = expanded;

  // ⚠️ THE ROW ONLY GETS A TOGGLE IF SOME QUOTE ACTUALLY OVERFLOWS, and that is
  // measured rather than assumed from the character count. The three quotes are
  // 409, 307 and 245 characters, and where each lands against a four-line clamp
  // depends on the card's width — a third of the row on desktop, the full screen
  // on a phone. A "Read more" under a quote already showing in full is the kind
  // of dead control a reader stops trusting.
  //
  // ⚠️ MEASURING IS SKIPPED WHILE EXPANDED, AND THAT GUARD IS THE WHOLE TRICK.
  // Without it the component ate its own control: expanding removes the clamp,
  // the ResizeObserver fires, `scrollHeight > clientHeight` is now false because
  // nothing is clamped any more, the report flips to false and the button
  // unmounts — so "Show less" never appeared and the row could be opened but
  // never closed. The overflow question is only meaningful in the collapsed
  // state, so that is the only state it is asked in.
  useEffect(() => {
    const el = quoteRef.current;
    if (!el) return undefined;

    const measure = () => {
      if (expandedRef.current) return;
      onClampChange(review.id, el.scrollHeight > el.clientHeight + 1);
    };
    measure();

    // Re-measure on resize: a phone rotating to landscape changes the line count
    // without remounting anything.
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [review.id, onClampChange]);

  return (
    <figure className="flex h-full flex-col rounded-2xl bg-card p-5 ring-1 ring-ink/[0.07] md:p-6">
      <blockquote
        ref={quoteRef}
        // line-clamp-4, not a max-height in pixels: it cuts on a line boundary
        // at whatever the type size resolves to, so the card never shows half a
        // row of letters. The clamp is removed outright when expanded rather
        // than raised, so a long quote is not capped a second time.
        className={`text-[14px] leading-relaxed text-ink/80 md:text-[15px] ${
          expanded ? "" : "line-clamp-4"
        }`}
      >
        {review.quote}
      </blockquote>

      {/* ⚠️ RENDERED ON EVERY CARD OR NONE, WHICH IS WHAT ALIGNS THEM. The three
          quotes are different lengths, so measured individually only some of
          them clamp and the row got a ragged line of buttons at different
          heights. Since one click now moves all three, a button on a card whose
          own text already fits is not a dead control — it still does the thing
          it says. */}
      {onToggle && (
        <button
          type="button"
          onClick={onToggle}
          className="mt-2 self-start text-[13px] font-medium text-plum transition-opacity hover:opacity-80"
        >
          {expanded ? FOR_OWNERS.lessLabel : FOR_OWNERS.moreLabel}
        </button>
      )}

      {/* flex-1 on the SPACER, not on the quote. With flex-1 on the quote itself
          the clamped text stretched to fill the card and the toggle sat at the
          bottom of a pool of empty space, a long way from the words it belongs
          to. This keeps the control directly under the last line and lets the
          slack fall below it, so all three attributions still line up. */}
      <div className="flex-1" />

      <figcaption className="mt-5 flex items-center gap-3 border-t border-ink/10 pt-4">
        {/* 36px, which is where a portrait stops being an icon and starts being
            a person — the Showcase gutter runs 24px, but that one sits inside a
            chat line and this one anchors a whole card.

            alt="" ON PURPOSE: the role and the business are in the two lines
            immediately beside it, so a screen reader announcing the face as well
            would read the same attribution twice. */}
        {review.avatar && (
          <span className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full ring-1 ring-ink/10">
            <Image src={review.avatar} alt="" fill sizes="36px" className="object-cover" />
          </span>
        )}
        {/* min-w-0 so a long business name truncates inside the row rather than
            pushing the portrait out of the card. */}
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-ink">{review.role}</p>
          {/* Every review carries a context line now, so this no longer needs the
              non-breaking-space trick that kept the three dividers aligned. */}
          <p className="mt-0.5 text-[13px] text-slate">{review.context}</p>
        </div>
      </figcaption>
    </figure>
  );
}

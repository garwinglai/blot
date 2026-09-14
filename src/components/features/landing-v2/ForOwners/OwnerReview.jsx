"use client";

import { useEffect, useRef } from "react";
import Image from "next/image";
import { FOR_OWNERS } from "@/content/landing-v2";

/**
 * One testimonial. No star row, no company logo.
 *
 * ⚠️ The portrait slot is real photos only, and stays empty until they exist.
 * These cards quote a specific performance number, so a generated face (unlike
 * the illustrative ones in ShowcaseAvatar.jsx) would be a nonexistent person
 * vouching for a performance claim. Point `avatar` at a real customer photo to
 * fill it in.
 *
 * The attribution sits below the quote, not above it, so the words are read
 * first and the speaker asked about second, the order a quote earns.
 *
 * Expanded state is not owned here. All three cards open and close together
 * from whichever button is clicked, see ForOwners. This component only reports
 * whether its own text overflows.
 */
export default function OwnerReview({ review, expanded, onToggle, onClampChange }) {
  const quoteRef = useRef(null);
  const expandedRef = useRef(false);
  expandedRef.current = expanded;

  // ⚠️ Whether the row gets a toggle is measured, not assumed from character
  // count, since where a quote lands against the four-line clamp depends on the
  // card's width. A "Read more" under a quote already showing in full is a
  // dead control.
  //
  // ⚠️ Measuring is skipped while expanded. Without this guard, expanding
  // removes the clamp, the ResizeObserver fires, overflow now reads false, and
  // the button unmounts itself before "Show less" can render, so the card can
  // open but never close.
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

      {/* ⚠️ Rendered on every card or none, so the row of buttons stays aligned
          even though the three quotes clamp at different lengths. Since one
          click moves all three cards, a button on a card whose own text
          already fits still does the thing it says. */}
      {onToggle && (
        <button
          type="button"
          onClick={onToggle}
          className="mt-2 self-start text-[13px] font-medium text-plum transition-opacity hover:opacity-80"
        >
          {expanded ? FOR_OWNERS.lessLabel : FOR_OWNERS.moreLabel}
        </button>
      )}

      {/* flex-1 on the spacer, not the quote, so the toggle sits directly under
          the last line and the slack falls below it, keeping the three
          attributions lined up. */}
      <div className="flex-1" />

      <figcaption className="mt-5 flex items-center gap-3 border-t border-ink/10 pt-4">
        {/* 36px, larger than the Showcase's 24px gutter avatar, since this one
            anchors a whole card rather than sitting inside a chat line.

            alt="" on purpose: the role and business are in the two lines right
            beside it, so a screen reader announcing the face too would read the
            same attribution twice. */}
        {review.avatar && (
          <span className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full ring-1 ring-ink/10">
            <Image src={review.avatar} alt="" fill sizes="36px" className="object-cover" />
          </span>
        )}
        {/* min-w-0 so a long business name truncates inside the row rather than
            pushing the portrait out of the card. */}
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-ink">{review.role}</p>
          <p className="mt-0.5 text-[13px] text-slate">{review.context}</p>
        </div>
      </figcaption>
    </figure>
  );
}

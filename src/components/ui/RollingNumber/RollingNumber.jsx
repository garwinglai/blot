"use client";

import { useEffect, useState } from "react";

const STRIP = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
// Each digit column is one line tall and the strip inside it is ten of those.
// Kept explicit rather than inherited: the column has to be exactly as tall as
// one digit for `translateY(-d * 10%)` to land digit `d` in the window, and an
// inherited line-height changes with every font size the number is used at.
const LINE = 1.1;

/**
 * One digit as a rolodex column: a 10-digit strip behind a one-digit window.
 *
 * Direction is free. `translateY` grows negative as the digit grows, so a rising
 * number scrolls the strip up and a falling one scrolls it down, with no need to
 * compare against the previous value.
 *
 * The transition is off on the first frame so a mounting card doesn't spin every
 * digit up from zero — only a CHANGE should animate.
 */
function Digit({ digit, delayMs }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  return (
    /* ⚠️ aria-hidden: the strip is TEN digits and only one is visible. Without this
       every reader of the text — screen readers, crawlers, Meta's link scraper — gets
       all ten per column, which is how "$59/month" reaches a scrape as a 22-digit run.
       The real value rides on the wrapper's sr-only span. */
    <span
      className="relative inline-block overflow-hidden"
      style={{ height: `${LINE}em`, lineHeight: LINE }}
      aria-hidden="true"
    >
      {/* Reserves the column's width. tabular-nums on the wrapper makes every
          digit the same width, so the window never resizes mid-roll. */}
      <span className="invisible">0</span>
      <span
        className="absolute left-0 top-0 flex flex-col motion-reduce:!transition-none"
        style={{
          transform: `translateY(-${digit * 10}%)`,
          transition: ready
            ? `transform 620ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms`
            : "none",
        }}
      >
        {STRIP.map((d) => (
          <span key={d} style={{ height: `${LINE}em`, lineHeight: LINE }}>
            {d}
          </span>
        ))}
      </span>
    </span>
  );
}

/**
 * A number that rolls to its new value like a ticker instead of cutting to it.
 *
 * Used on prices, where the point of the animation is legibility rather than
 * decoration: the reader watches $59 become $50, so the discount doesn't need
 * the old price left on screen struck through to be understood.
 *
 * Digits stagger left to right so the roll reads as one movement.
 */
export default function RollingNumber({ value, prefix = "", suffix = "", className = "" }) {
  const text = (Number(value) || 0).toLocaleString("en-US");
  const label = `${prefix}${text}${suffix}`;

  return (
    // items-end, not items-baseline: a digit column is overflow-hidden, so its
    // baseline is its bottom edge rather than the digits' own. Forcing the same
    // line-height on every child and aligning bottoms puts them back in line.
    <span
      className={`inline-flex items-end tabular-nums ${className}`}
      style={{ lineHeight: LINE }}
      aria-label={label}
    >
      {/* The one place the price exists as plain readable text. */}
      <span className="sr-only">{label}</span>
      <span aria-hidden="true">{prefix}</span>
      {text.split("").map((char, i) =>
        char >= "0" && char <= "9" ? (
          <Digit key={i} digit={Number(char)} delayMs={i * 45} />
        ) : (
          <span key={i} aria-hidden="true">
            {char}
          </span>
        ),
      )}
      <span aria-hidden="true">{suffix}</span>
    </span>
  );
}

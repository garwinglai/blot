"use client";

import { PRESS } from "../press";

/**
 * The one thing to do on this page. Rendered in the nav, in the hero, and again
 * at the bottom, from one component so the three can't drift in label or shape.
 *
 * The label names what the click produces, not the click.
 *
 * ⚠️ bg-ink/text-paper, not bg-coal/text-cream. Coal and cream do not flip with
 * the theme, so a coal button nearly disappears on the dark landing page. Ink and
 * paper flip as a pair and hold about 15:1 contrast in both themes.
 *
 * `compact` is the nav's size. Only the padding tightens.
 *
 * PRESS (press.js) is shared with the pricing card and the hero pill. It needs
 * this element's `duration-200` as the base it overrides while pressed.
 */
export default function StartCta({
  label,
  onClick,
  fullWidth = false,
  compact = false,
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-2 rounded-md bg-ink font-medium text-paper shadow-sm transition-all duration-200 hover:opacity-90 ${PRESS} ${
        compact ? "px-5 py-2.5 text-[15px]" : "px-7 py-4 text-[15px] md:text-base"
      } ${fullWidth ? "w-full" : ""}`}
    >
      {label}
    </button>
  );
}

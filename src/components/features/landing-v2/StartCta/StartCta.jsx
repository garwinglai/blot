"use client";

/**
 * The one thing to do on this page. Rendered in the nav, in the hero, and again
 * at the bottom, from one component so the three can't drift in label or shape.
 *
 * This replaced a URL field paired with a "Get Started" button. The field wasn't
 * a gate — it rode a cookie through signup to pre-answer onboarding step 1 — but
 * it asked the reader to compose an answer before they had agreed to anything,
 * and a field is a decision where a button is a step. Onboarding still asks for
 * the website; it just asks it after the signup, not before.
 *
 * The label names what the click produces, not the click ("Get Started" is true
 * of every button ever made). Saying it is free here is a claim the product has
 * to honor: the onboarding paywall is skippable and the signup grant covers
 * roughly one campaign, so it does.
 *
 * No trailing arrow. The label already says where the click goes, so the arrow
 * was decoration repeating it, and it read as chrome on the one control the page
 * is built around.
 *
 * `compact` is the nav's size and nothing else changes with it: same coal, same
 * radius, same weight, same family. Only the padding tightens. A nav bar cannot
 * carry the hero's full 56px control without becoming a 77px band, and a CTA up
 * there that matches the hero pixel for pixel competes with the one the fold is
 * actually built around instead of pointing at it.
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
      className={`inline-flex items-center justify-center gap-2 rounded-md bg-coal font-medium text-cream shadow-sm transition-all duration-200 hover:opacity-90 ${
        compact ? "px-5 py-2.5 text-[15px]" : "px-7 py-4 text-[15px] md:text-base"
      } ${fullWidth ? "w-full" : ""}`}
    >
      {label}
    </button>
  );
}

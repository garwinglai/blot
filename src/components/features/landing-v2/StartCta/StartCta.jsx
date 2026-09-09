"use client";

import { PRESS } from "../press";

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
 * ⚠️ bg-ink/text-paper, NOT bg-coal/text-cream. coal and cream are the two
 * FIXED anchors in the palette — they do not flip with the theme — so on the
 * dark landing page a coal button (#2a2a2e) sat on paper (#151419) and the one
 * control the whole page is built around all but disappeared. ink and paper DO
 * flip, and they flip as a pair: near-black on near-white in light, near-white
 * on near-black in dark, ~15:1 both ways. In light mode this is visually the
 * same button it has always been (ink #1e1d22 against coal #2a2a2e).
 *
 * `compact` is the nav's size and nothing else changes with it: same fill, same
 * radius, same weight, same family. Only the padding tightens. A nav bar cannot
 * carry the hero's full 56px control without becoming a 77px band, and a CTA up
 * there that matches the hero pixel for pixel competes with the one the fold is
 * actually built around instead of pointing at it.
 *
 * ⚠️ THE PRESS IS NOT DECORATION, which is why it survives the motion policy:
 * it fires only while a finger or cursor is actually down, and it is the one
 * thing on the page that confirms the click landed before the modal opens. See
 * PRESS in landing-v2 — this string is shared with the pricing card and the
 * hero pill so the page's one ask feels the same everywhere it appears.
 *
 * The asymmetric duration is the whole feel: 75ms down so the button is already
 * under the finger, 200ms back up so releasing is a settle rather than a snap.
 * `active:duration-75` only overrides the base while pressed, which is exactly
 * that split.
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

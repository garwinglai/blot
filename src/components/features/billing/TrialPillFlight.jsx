"use client";

import { motion } from "motion/react";

const EASE = [0.4, 0, 0.2, 1];

/**
 * The pill, in the air. Rendered for ~400ms after the X is clicked, then it hands
 * over to the rail row.
 *
 * ⚠️ IT IS A GHOST AT THE PILL'S EXACT RECTANGLE, MOVED BY TRANSFORM ONLY. The
 * obvious version animates `top`/`left`/`width` from one rect to the other, which
 * lays out the whole page on every frame of the flight. This is pinned where the
 * pill was and travels on x/y/scale, so the browser only composites.
 *
 * ⚠️ IT IS NOT A COPY OF THE PILL'S MARKUP, AND SHOULD NOT BECOME ONE. Keeping the
 * "Pick a plan" button and the X in flight means maintaining the same chrome in
 * two files so that a shrinking, fading object can carry two controls nobody can
 * click. What has to survive the trip is the thing the row inherits: the number
 * of days.
 *
 * The reduced-motion case never reaches here — the pill docks outright. See
 * TrialCountdownPill.
 */
export default function TrialPillFlight({ from, to, label, urgent, onLand }) {
  // Centre to centre. `to` is the row's wrapper, which is zero-height until the
  // row grows inside it, so fall back to one row's worth of height (30px) to aim
  // at where the middle of the row is about to be rather than at its top edge.
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + (to.height || 30) / 2 - (from.top + from.height / 2);

  return (
    <motion.div
      aria-hidden="true"
      className="pointer-events-none fixed z-[90]"
      style={{ top: from.top, left: from.left, width: from.width, height: from.height }}
      initial={{ x: 0, y: 0, scale: 1, opacity: 1 }}
      animate={{ x: dx, y: dy, scale: 0.35, opacity: 0 }}
      // The fade runs behind the travel on purpose (easeIn holds it near-opaque
      // for the first half), or the pill is invisible before it is anywhere near
      // the rail and the flight stops explaining where it went.
      transition={{ duration: 0.4, ease: EASE, opacity: { duration: 0.4, ease: "easeIn" } }}
      onAnimationComplete={onLand}
    >
      <div
        className={`flex h-full items-center justify-center whitespace-nowrap rounded-full px-4 text-sm font-medium shadow-lg ring-1 backdrop-blur ${
          urgent ? "bg-plum text-on-plum ring-plum/40" : "bg-raised/95 text-ink ring-ink/10"
        }`}
      >
        {label}
      </div>
    </motion.div>
  );
}

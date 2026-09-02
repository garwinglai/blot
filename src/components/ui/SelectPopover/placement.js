/**
 * Where a portalled dropdown goes, given where its trigger ended up.
 *
 * ⚠️ PURE, AND TAKING THE VIEWPORT AS AN ARGUMENT, so the arithmetic can be
 * tested. It is the one part of the portal that can be wrong in a way nobody
 * notices until a list opens off the bottom of someone's laptop screen.
 *
 * ⚠️ THE COMPACT FORM HANGS OFF THE TRIGGER'S RIGHT EDGE. That is how it is used
 * — a quiet control at the right end of a header — and a 320px list opening
 * rightwards from there starts off the side of the panel and, in a narrow
 * window, off the screen entirely.
 *
 * ⚠️ AND IT FLIPS UP WHEN THERE IS NO ROOM BELOW. The form's own select sits
 * halfway down the panel, so on a short window the rows past the fold were
 * simply unreachable — the same failure the portal was added to fix, rotated
 * ninety degrees. Whichever side has more room wins, and the list is capped to
 * that room so the footer stays visible rather than being pushed off the end.
 */

/** How tall the list wants to be. Below this, opening upwards is worth it. */
const IDEAL_HEIGHT = 288;
/** The footer ("kept for 30 days", "+ Add a product") sits under the rows. */
const FOOTER = 48;
const COMPACT_WIDTH = 320;
/** Never flush against the window edge, and never thinner than a few rows. */
const EDGE = 8;
const MIN_HEIGHT = 120;

export function placement(rect, { compact = false, vw, vh } = {}) {
  const width = compact ? COMPACT_WIDTH : Math.round(rect.width);
  const below = vh - rect.bottom - EDGE * 2;
  const above = rect.top - EDGE * 2;
  const up = below < IDEAL_HEIGHT && above > below;

  return {
    left: Math.round(
      Math.max(EDGE, Math.min(compact ? rect.right - width : rect.left, vw - width - EDGE)),
    ),
    width,
    maxHeight: Math.round(Math.min(IDEAL_HEIGHT + FOOTER, Math.max(up ? above : below, MIN_HEIGHT))),
    ...(up ? { bottom: Math.round(vh - rect.top + 4) } : { top: Math.round(rect.bottom + 4) }),
  };
}

/**
 * When the in-app money-back offer comes back after someone closes it.
 *
 * Six hours, every time. No backoff and no cap, because the offer already has a
 * hard stop: the per-account 3-day window in challengeEligibility closes on its
 * own and every surface goes quiet at once. Adding a dismissal cap on top would
 * be a second, invisible way to end the same thing.
 *
 * Six hours over a 3-day window means a determined closer sees it a handful of
 * times at most, and never twice in one sitting.
 *
 * NOTE: this lives in localStorage, so the schedule is per BROWSER, not per
 * account. A second device gets its own run of it. The eligibility window is
 * server-side, so the hard deadline holds either way.
 */

const KEY = "blot-challenge-snooze";

/** Quiet period after each close. */
export const SNOOZE_HOURS = 6;

const SNOOZE_MS = SNOOZE_HOURS * 3600000;

/** True when the offer is allowed on screen right now. */
export function isSnoozeElapsed(now = Date.now()) {
  try {
    const until = Number(localStorage.getItem(KEY)) || 0;
    return now >= until;
  } catch {
    // Unreadable or unavailable storage reads as "not snoozed" — the worst case
    // is showing the offer once more, which is the safe direction.
    return true;
  }
}

/** Record a close and start the next quiet period. */
export function recordDismissal(now = Date.now()) {
  try {
    localStorage.setItem(KEY, String(now + SNOOZE_MS));
  } catch {
    // Private mode or a full quota. The offer reappears on the next load, which
    // is a smaller failure than crashing the close button.
  }
}

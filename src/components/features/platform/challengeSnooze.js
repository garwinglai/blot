/**
 * When the in-app money-back offer comes back after someone closes it.
 *
 * Backing off rather than looping on a fixed timer. A 3-day loop treats the
 * first dismissal the same as the fifth, and by the fifth the user has answered
 * — that's the pattern that gets a product muted. Each close buys a longer
 * quiet period, and after the last one the offer stops appearing on its own.
 *
 * It is never actually lost: the billing page carries its own entry point, so
 * "stop showing this" costs nothing except the interruption.
 *
 * NOTE: this lives in localStorage, so the schedule is per BROWSER, not per
 * account. A second device gets its own run of the schedule. Making it per
 * account needs a column on user_credits.
 */

const KEY = "blot-challenge-snooze";
const DAY_MS = 86400000;

/** Quiet period after the 1st, 2nd, and 3rd close. After that, no more. */
export const SNOOZE_DAYS = [3, 7, 14];

function read() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (!raw || typeof raw !== "object") return { count: 0, until: 0 };
    return { count: Number(raw.count) || 0, until: Number(raw.until) || 0 };
  } catch {
    // Unparseable or unavailable storage reads as "never dismissed" — the worst
    // case is showing the offer once more, which is the safe direction.
    return { count: 0, until: 0 };
  }
}

/** True when the offer is allowed on screen right now. */
export function isSnoozeElapsed(now = Date.now()) {
  const { count, until } = read();
  if (count >= SNOOZE_DAYS.length) return false; // said no enough times
  return now >= until;
}

/** Record a close and start the next quiet period. */
export function recordDismissal(now = Date.now()) {
  const { count } = read();
  const next = count + 1;
  const days = SNOOZE_DAYS[next - 1] ?? 0;
  try {
    localStorage.setItem(KEY, JSON.stringify({ count: next, until: now + days * DAY_MS }));
  } catch {
    // Private mode or a full quota. The offer reappears on the next load, which
    // is a smaller failure than crashing the close button.
  }
}

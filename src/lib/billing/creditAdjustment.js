/**
 * What one admin credit adjustment will actually do, as pure arithmetic.
 *
 * Split out of the modal so the numbers an admin is SHOWN and the number that
 * gets SENT come from one place. Every failure mode on that screen is the two
 * disagreeing — a clamp that is applied but not previewed, or previewed but not
 * applied — and that is a class of bug you cannot catch by reading JSX.
 *
 * Mirrors the clamp in `grantAdminCredits`. The server is the authority (this
 * runs on a balance that could be seconds stale); this exists so the preview
 * tells the truth, not so the client can be trusted.
 */

/**
 * @param {object} args
 * @param {string} args.amount   — raw field text, always entered unsigned
 * @param {"add"|"remove"} args.mode
 * @param {number} args.purchased — the user's current purchased balance
 * @returns {{
 *   applied: number,   // magnitude that will actually move (0 when nothing will)
 *   signed: number,    // what to POST as `credits` — negative when removing
 *   newTotal: number,  // purchased balance afterwards
 *   valid: boolean,    // is this submittable
 *   clamped: boolean,  // asked to remove more than they hold
 *   empty: boolean,    // asked to remove from a zero balance
 * }}
 */
export function previewAdjustment({ amount, mode, purchased = 0 }) {
  const removing = mode === "remove";
  const held = Math.max(0, purchased || 0);
  const raw = Math.abs(Number(String(amount ?? "").trim()));
  const entered = String(amount ?? "").trim() !== "" && Number.isInteger(raw) && raw > 0;

  if (!entered) {
    return {
      applied: 0, signed: 0, newTotal: held, valid: false, clamped: false, empty: false,
    };
  }

  // Removing more than they hold takes everything and no more. Credits already
  // spent are gone — there is nothing on the account to reach.
  const applied = removing ? Math.min(raw, held) : raw;

  return {
    applied,
    signed: removing ? -applied : applied,
    newTotal: removing ? held - applied : held + applied,
    valid: applied > 0,
    clamped: removing && raw > held && held > 0,
    empty: removing && held === 0,
  };
}

/**
 * Split a typed value into a mode and an unsigned amount.
 *
 * A leading minus still means "remove". That was the ONLY way to remove credits
 * before the modal had a toggle, so an admin with the habit typing "-500" under
 * an "Add" heading must not silently get a grant — the sign moves the toggle and
 * is then stripped, so the control and the field can never disagree.
 */
export function readSignedInput(next, currentMode) {
  const text = String(next ?? "").trim();
  if (text.startsWith("-")) return { mode: "remove", amount: text.slice(1) };
  return { mode: currentMode, amount: next };
}

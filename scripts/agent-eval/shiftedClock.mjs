/**
 * Moves this process's clock to a past morning, so every "now" the analyzer computes
 * (today's date line, days since launch, days since delivery) reads as the replayed day.
 *
 * ⚠️ Shifted, not frozen: time still passes, so timeouts and retries behave normally.
 * Only `new Date()` and `Date.now()` move; Meta and the database still stamp real time,
 * which is why the harness times its own steps with `RealDate`.
 */

export const RealDate = Date;
let offsetMs = 0;

class ShiftedDate extends RealDate {
  constructor(...args) {
    if (args.length) super(...args);
    else super(RealDate.now() + offsetMs);
  }
  static now() {
    return RealDate.now() + offsetMs;
  }
}

/** Install once, before any app module is imported. */
export function installShiftedClock() {
  globalThis.Date = ShiftedDate;
}

/** Make "now" read as `asOf` (YYYY-MM-DD) at `hourUtc` (default 14:00 UTC, about 7am Pacific). */
export function setMorning(asOf, hourUtc = 14) {
  offsetMs = new RealDate(`${asOf}T${String(hourUtc).padStart(2, "0")}:00:00Z`).getTime() - RealDate.now();
}

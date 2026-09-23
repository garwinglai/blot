/**
 * When a schedule next fires, as a UTC instant.
 *
 * This is the whole contract between what the owner picked and what the sweeper
 * queries. The sweeper asks one question — `next_run_at <= now()` — so every
 * cadence, weekday, hour and timezone decision is resolved here, once, on write and
 * again after each run. Nothing downstream does timezone arithmetic.
 *
 * ⚠️ STRICTLY AFTER `from`, ALWAYS. Returning an instant equal to `from` would let a
 * schedule that just ran be claimed again on the sweeper's next pass, five minutes
 * later, for a second paid analysis of the same data.
 *
 * ⚠️ AND IT FIRES `AGENT_LEAD_HOURS` BEFORE THE TIME THE OWNER PICKED. `hour`/`minute` are the
 * DEADLINE — when they want the read waiting for them — not when the work starts. One report
 * takes ~277s and the sweep drains two schedules per five-minute tick, so an agent that began at
 * 08:00 would deliver after 08:00, and later on a busy morning. Starting early turns "8:00" into
 * a window that ENDS at 8:00, which is the promise the UI makes.
 *
 * ⚠️ THE LEAD BELONGS HERE AND NOWHERE ELSE. Four places compute a next run (create, edit,
 * resume-at-go-live, advance-after-run) and a lead applied per call site is one forgotten call
 * away from an agent two hours out of step with its own description. The stored `hour` is never
 * shifted, so the column keeps meaning what the owner chose.
 */

import { localDateIn, instantForLocal, addDays } from "./zone";
import { AGENT_LEAD_HOURS } from "./agentDefaults";

const LEAD_MS = AGENT_LEAD_HOURS * 60 * 60 * 1000;

export const CADENCES = ["daily", "weekly", "monthly"];

// How far ahead to look for a matching day. Monthly is the long one: from the 29th,
// the next 28th is up to 31 days out, and a two-month window absorbs any short month.
const SEARCH_DAYS = { daily: 2, weekly: 8, monthly: 62 };

/** Does this calendar day satisfy the cadence? */
function dayMatches(date, { cadence, weekday, dayOfMonth }) {
  if (cadence === "daily") return true;
  if (cadence === "weekly") return date.weekday === weekday;
  if (cadence === "monthly") return date.day === dayOfMonth;
  return false;
}

/**
 * @param {object} schedule
 * @param {"daily"|"weekly"|"monthly"} schedule.cadence
 * @param {number} [schedule.weekday]     - 0-6, Sunday first. Weekly only.
 * @param {number} [schedule.dayOfMonth]  - 1-28. Monthly only.
 * @param {number} schedule.hour          - 0-23, local to `timezone`. The DEADLINE: the run
 *                                          returned is AGENT_LEAD_HOURS before it.
 * @param {number} schedule.minute        - 0 or 30
 * @param {string} schedule.timezone      - IANA zone
 * @param {Date} [from]                   - compute the first run strictly after this
 * @returns {Date|null} the instant the run STARTS, or null when the schedule can't resolve
 */
export function nextRunAt(schedule, from = new Date()) {
  const { cadence, weekday = null, dayOfMonth = null, hour = 7, minute = 0, timezone } = schedule || {};
  if (!CADENCES.includes(cadence) || !timezone) return null;
  if (cadence === "weekly" && !Number.isInteger(weekday)) return null;
  if (cadence === "monthly" && !Number.isInteger(dayOfMonth)) return null;

  let date;
  try {
    date = localDateIn(timezone, from);
  } catch {
    return null; // unknown zone — the caller validates, this is the backstop
  }

  // Walk forward a day at a time rather than deriving the next match arithmetically.
  // It costs at most 62 cheap iterations and it cannot get a month boundary, a leap
  // year or a DST weekend subtly wrong, which the clever version reliably does.
  for (let i = 0; i <= SEARCH_DAYS[cadence]; i++) {
    const candidate = i === 0 ? date : addDays(date, i);
    if (!dayMatches(candidate, { cadence, weekday, dayOfMonth })) continue;
    const deadline = instantForLocal({ ...candidate, hour, minute }, timezone);
    /**
     * ⚠️ THE LEAD IS SUBTRACTED FROM THE INSTANT, NOT FROM THE WALL HOUR, and the comparison is
     * against the RUN rather than the deadline. Two reasons, both bugs avoided:
     *
     * Real hours, because this is processing time. Taking two off the wall clock would need
     * wrapping past midnight into the previous day and would silently become one hour or three
     * across a DST weekend, which is exactly when a scheduler must not slip.
     *
     * And comparing the run to `from` is what stops a same-day miss firing instantly: at 07:00
     * the 08:00 deadline is still ahead, but its 06:00 run is behind, and returning that would
     * have the sweeper claim it on its very next pass. Checking the run walks on to tomorrow.
     */
    const run = new Date(deadline.getTime() - LEAD_MS);
    if (run.getTime() > from.getTime()) return run;
  }
  return null;
}

/**
 * The instant to store after a run finishes.
 *
 * ⚠️ MEASURED FROM NOW, NOT FROM THE RUN THAT WAS DUE. A schedule due at 07:00 whose
 * analysis finished at 07:03 must go to tomorrow, not to 07:00 today, which is
 * already in the past and would be claimed again immediately. Passing `now` also
 * means a schedule that was missed while paused resumes on its next real occurrence
 * instead of firing a backlog of reports nobody wants at once.
 */
export function advanceAfterRun(schedule, now = new Date()) {
  return nextRunAt(schedule, now);
}

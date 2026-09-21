/**
 * The column writes that end a run, in one place.
 *
 * Three fields always move together at the end of a run — the lease is released, the
 * outcome is recorded, and the next occurrence is set. Writing them by hand at each
 * of the several exits in runSchedule is how a schedule ends up claimed forever
 * because one early return forgot to clear `claimed_at`.
 */

import { advanceAfterRun } from "@/lib/scheduler/nextRunAt";

/**
 * Release the lease and record what happened, without scheduling anything further.
 * Used by the pause paths, where there is deliberately no next run.
 */
export function clearRun({ status, error = null, at = new Date() }) {
  return {
    claimed_at: null,
    last_run_at: at.toISOString(),
    last_run_status: status,
    last_error: error ? String(error).slice(0, 500) : null,
    updated_at: at.toISOString(),
  };
}

/**
 * Release the lease, record the outcome, and line up the next occurrence.
 *
 * ⚠️ `next_run_at` IS DERIVED FROM NOW, NOT FROM THE SLOT THAT WAS DUE. An analysis
 * takes minutes, so re-deriving from the due time can land in the past and the sweep
 * five minutes later would claim the same schedule again — a second paid analysis of
 * data that hasn't changed.
 */
export function completeRun(schedule, { status, error = null, at = new Date() }) {
  const next = advanceAfterRun(
    {
      cadence: schedule.cadence,
      weekday: schedule.weekday,
      dayOfMonth: schedule.day_of_month,
      hour: schedule.hour,
      minute: schedule.minute,
      timezone: schedule.timezone,
    },
    at,
  );
  return {
    ...clearRun({ status, error, at }),
    // A schedule whose cadence can no longer be resolved (a timezone the runtime
    // stopped recognising) keeps its lease cleared but gets no next run, so it goes
    // quiet instead of being retried every five minutes forever.
    next_run_at: next ? next.toISOString() : null,
  };
}

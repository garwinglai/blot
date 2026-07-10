/**
 * How long each executed move needs before its effect is readable — conversion
 * attribution settles and Meta's learning re-stabilizes. An action stays
 * "monitoring" until this window closes; after that it can be evaluated.
 *
 * Keyed by the decision_log action vocabulary (scale/pause/...), which differs
 * from the registry's (scale_budget/...). Single source of truth: the on-demand
 * analyzer's action ledger AND the outcome-measurement sweep both key off this so
 * they agree on when a move is old enough to judge.
 */
export const MONITOR_WINDOWS_DAYS = {
  scale: 7, reduce: 7, revert: 7, duplicate: 7,
  pause: 3, resume: 3, archive: 3,
};

export const DEFAULT_MONITOR_WINDOW_DAYS = 7;

export function monitorWindowFor(actionType) {
  return MONITOR_WINDOWS_DAYS[actionType] ?? DEFAULT_MONITOR_WINDOW_DAYS;
}

// Attribution floor: don't judge conversion outcomes until Meta's click tail (currently a
// 7-day max window) has settled.
export const MIN_SETTLE_DAYS = 7;
// The daily sync only reaches yesterday, so the last day of the post window lands one day
// late — wait one extra day so a move is judged against a FULLY synced post window.
export const POST_SYNC_LAG_DAYS = 1;

/**
 * How many days after a move its measured outcome is available — the SINGLE definition of
 * "ready to judge", shared by the outcome sweep (which writes the verdict) and the analyzer's
 * action ledger (which decides when to stop saying "too soon"). Keeping them in lockstep is
 * what stops the analyzer from claiming a verdict the sweep hasn't produced yet.
 */
export function outcomeReadyDays(actionType) {
  return Math.max(monitorWindowFor(actionType), MIN_SETTLE_DAYS) + POST_SYNC_LAG_DAYS;
}

/**
 * When to ask Meta whether a waiting agent's campaign went live, and when to stop asking.
 *
 * ⚠️ THE PROBLEM THIS SOLVES IS A TRIGGER, NOT A SCHEDULE. An agent parked on a pushed
 * campaign is switched on by `syncAgentsToCampaignStatus`, and the only things that ever
 * called it were a page load and an already-active run. So an owner who took their campaign
 * live in Ads Manager and did not come back to Blot never got a report: the one code path that
 * would have armed their agent was waiting on a browser tab. The sweep calls the same check on
 * a clock instead, and these are the rules for how often and for how long.
 *
 * Pure: no client, no network. The service decides what to do with the answers.
 */

import { nextRunAt } from "./nextRunAt";
import { MAX_WAIT_DAYS, LAUNCH_NUDGE_DAYS } from "./agentDefaults";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * How close to its window an agent has to be before Blot spends a call on it.
 *
 * ⚠️ SIZED TO THE TICK, NOT TO TASTE. The sweep runs every five minutes, so a window of 15
 * catches each waiting agent about three times a day and still survives a skipped tick. An
 * hour would have cost twelve. The only thing latency here buys or loses is whether an agent
 * is armed in time for THIS morning, and a campaign taken live after its window has passed is
 * meant to wait for tomorrow either way.
 */
export const CHECK_WINDOW_MS = 15 * 60 * 1000;

/**
 * When the current wait began.
 *
 * ⚠️ THE LATER OF THE TWO, BECAUSE EITHER ONE ALONE IS WRONG. `pushed_at` alone would start the
 * clock at a push and never restart it, so an agent the owner switched back on would expire
 * again on the very next sweep. `updated_at` alone would start it at plan build, and a plan that
 * sat for three weeks before being pushed would arrive on Meta already expired — while nothing
 * was being polled at all, because a campaign that is not on Meta is never checked.
 *
 * `updated_at` is only written by create, owner edit, pause and resume (there is no trigger on
 * the table), so for a waiting agent it means exactly "when this wait started".
 */
export function waitingSince(schedule, campaign) {
  const stamps = [schedule?.updated_at, campaign?.pushed_at]
    .map((s) => (s ? new Date(s).getTime() : NaN))
    .filter((n) => Number.isFinite(n));
  return stamps.length ? new Date(Math.max(...stamps)) : null;
}

/**
 * Has this agent waited longer than Blot keeps asking?
 *
 * ⚠️ AN AGENT WE CANNOT DATE IS NEVER EXPIRED. Switching off someone's monitoring because two
 * timestamps failed to parse is the wrong way to be wrong; the cost of the other mistake is one
 * Graph call a day.
 */
export function hasExpired(schedule, campaign, now = new Date()) {
  const since = waitingSince(schedule, campaign);
  if (!since) return false;
  return now.getTime() - since.getTime() > MAX_WAIT_DAYS * DAY_MS;
}

/**
 * Is this agent close enough to its own window to be worth a call?
 *
 * Compares against the run the agent WOULD take, lead hours and all, so the check lands just
 * before the report it is meant to enable rather than at some hour unrelated to it.
 */
export function isDueForCheck(schedule, now = new Date()) {
  const run = nextRunAt(
    {
      cadence: schedule?.cadence,
      weekday: schedule?.weekday,
      dayOfMonth: schedule?.day_of_month,
      hour: schedule?.hour,
      minute: schedule?.minute,
      timezone: schedule?.timezone,
    },
    now,
  );
  if (!run) return false;
  const delta = run.getTime() - now.getTime();
  return delta > 0 && delta <= CHECK_WINDOW_MS;
}

/**
 * Which reminder this wait has reached: the latest day in LAUNCH_NUDGE_DAYS it is past, or null.
 * Only the latest, so a wait first seen on day 8 sends the day-7 word and never the day-1 one.
 */
export function nudgeStage(schedule, campaign, now = new Date()) {
  const since = waitingSince(schedule, campaign);
  if (!since) return null;
  const days = (now.getTime() - since.getTime()) / DAY_MS;
  return [...LAUNCH_NUDGE_DAYS].reverse().find((d) => days >= d) ?? null;
}

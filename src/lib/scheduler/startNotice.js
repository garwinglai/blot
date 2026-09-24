/**
 * When this agent will actually start, said in the modal where the owner decides.
 *
 * ⚠️ THE SILENT CASE WAS THE BUG, NOT THE PERMISSIVE ONE. Creating an agent on a campaign that
 * is not live is correct and is the product's main flow — Blot makes one at plan build, when
 * the campaign is `planning` — but the modal said nothing about it, so the owner set up a
 * morning report and had no way to know it would not arrive tomorrow. Refusing the create
 * instead is the rule `findWatchableCampaign` used to have, and it made the whole feature
 * unreachable: with nothing live in the database every manual path was a dead end.
 *
 * ⚠️ "NOT LIVE" IS TWO SITUATIONS WITH TWO DIFFERENT FIXES, and telling them apart is the
 * point. A campaign that never launched needs launching; a paused one needs restarting.
 * `went_live_at` is what separates them, the same tiebreaker the page header already uses.
 *
 * ⚠️ AND IT NAMES THE ONE THING THAT WOULD START IT, which is the house rule every automatic
 * pause notification already follows. A line that says only "this will not run" leaves the
 * owner to work out why, in a dialog they opened to do something else.
 *
 * Pure: it takes the timing the owner is choosing, not a saved row, so the line moves with the
 * form while they are still editing it.
 */

import { nextRunAt } from "./nextRunAt";
import { windowPhrase } from "./describeSchedule";

/**
 * @param {Object} timing - the form's cadence/weekday/day_of_month/hour/minute/timezone
 * @param {Object} state
 * @param {boolean} state.isLive      - the campaign is live on Meta
 * @param {string|null} state.wentLiveAt - null means it has never run
 * @param {boolean} [state.editing]   - editing an existing agent rather than creating one
 * @returns {string|null} the line to draw, or null for nothing worth saying
 */
export function agentStartNotice(timing, { isLive, wentLiveAt = null, editing = false }) {
  if (!isLive) {
    return wentLiveAt
      ? "This campaign is paused on Meta, so nothing will run. Blot starts watching again the morning after you turn it back on."
      : "This campaign isn't live on Meta yet, so nothing will run. Blot starts watching the morning after you launch it.";
  }

  /**
   * Live and already set up: the next run is on the pill and on the settings row, and repeating
   * it here would be a third surface to keep in step for no new information.
   */
  if (editing) return null;

  /**
   * ⚠️ COMPUTED, NEVER THE WORD "TOMORROW". `nextRunAt` applies the two-hour lead and refuses an
   * instant that has already gone, so an agent set up at 3am runs the SAME morning and one set
   * up at 9am runs the next. Either hardcoded word is wrong half the time.
   */
  const run = nextRunAt({
    cadence: timing?.cadence,
    weekday: timing?.weekday,
    dayOfMonth: timing?.day_of_month,
    hour: timing?.hour,
    minute: timing?.minute,
    timezone: timing?.timezone,
  });
  if (!run) return null;

  try {
    const day = new Intl.DateTimeFormat("en-US", {
      timeZone: timing.timezone, weekday: "long", month: "short", day: "numeric",
    }).format(run);
    return `Your first report arrives ${day}, between ${windowPhrase(timing.hour, timing.minute)}.`;
  } catch {
    return null;
  }
}

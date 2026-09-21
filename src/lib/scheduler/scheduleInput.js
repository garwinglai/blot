/**
 * What a schedule may contain, checked before anything is stored.
 *
 * Pure, so the rules are testable without a database, and one function so the create
 * route and the edit route cannot drift into accepting different things.
 *
 * ⚠️ THE CHECKS MIRROR THE TABLE'S OWN CONSTRAINTS ON PURPOSE. Postgres will refuse a
 * bad row either way; the point of repeating the rules here is that a 400 naming the
 * field beats a 500 carrying a constraint name, and `campaign_schedules_cadence_shape`
 * means nothing to the person who picked "weekly" and no weekday.
 */

import { CADENCES } from "./nextRunAt";
import { isValidTimeZone } from "./zone";

export const MAX_NAME_LENGTH = 60;
// The 29th, 30th and 31st don't exist every month, and a report someone believes they
// scheduled and never receives is worse than not offering the day. See the migration.
export const MAX_DAY_OF_MONTH = 28;

/**
 * @param {object} input - the request body
 * @param {boolean} [partial] - an edit: absent fields keep their stored value
 * @returns {{ ok: true, value: object } | { ok: false, error: string }}
 */
export function validateScheduleInput(input, { partial = false } = {}) {
  const out = {};
  const has = (key) => input?.[key] !== undefined && input?.[key] !== null;
  const require = (key) => !partial || has(key);

  if (!partial || has("name")) {
    const name = String(input?.name ?? "").trim();
    if (!name) return { ok: false, error: "Give this schedule a name." };
    if (name.length > MAX_NAME_LENGTH) return { ok: false, error: `Keep the name under ${MAX_NAME_LENGTH} characters.` };
    out.name = name;
  }

  if (!partial || has("campaign_entity_id")) {
    if (!has("campaign_entity_id")) return { ok: false, error: "Pick a campaign to watch." };
    out.campaign_entity_id = String(input.campaign_entity_id);
  }

  if (require("cadence") || has("cadence")) {
    const cadence = input?.cadence;
    if (!CADENCES.includes(cadence)) return { ok: false, error: "Choose daily, weekly or monthly." };
    out.cadence = cadence;

    // ⚠️ The day fields are set TOGETHER with the cadence, always, including the
    // nulls. Changing weekly → daily while leaving `weekday` behind would violate
    // the table's shape constraint, and the row it describes would be unreadable.
    out.weekday = null;
    out.day_of_month = null;

    if (cadence === "weekly") {
      const weekday = Number(input?.weekday);
      if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
        return { ok: false, error: "Pick which day of the week." };
      }
      out.weekday = weekday;
    }

    if (cadence === "monthly") {
      const day = Number(input?.day_of_month);
      if (!Number.isInteger(day) || day < 1 || day > MAX_DAY_OF_MONTH) {
        return { ok: false, error: `Pick a day from 1 to ${MAX_DAY_OF_MONTH}.` };
      }
      out.day_of_month = day;
    }
  }

  if (!partial || has("hour")) {
    const hour = Number(input?.hour ?? 7);
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) return { ok: false, error: "Pick a time of day." };
    out.hour = hour;
  }

  if (!partial || has("minute")) {
    const minute = Number(input?.minute ?? 0);
    if (minute !== 0 && minute !== 30) return { ok: false, error: "Pick a time on the hour or the half hour." };
    out.minute = minute;
  }

  if (!partial || has("timezone")) {
    const timezone = input?.timezone;
    // A wrong zone silently sends the report at the wrong hour forever, and nobody
    // reports it as a bug — they just stop trusting the time. Refuse it instead.
    if (!isValidTimeZone(timezone)) return { ok: false, error: "Couldn't read your timezone. Try again." };
    out.timezone = timezone;
  }

  for (const key of ["notify_in_app", "notify_email"]) {
    if (has(key)) out[key] = !!input[key];
  }

  // At least one way to hear about it, or the schedule runs and tells nobody.
  const inApp = out.notify_in_app ?? input?.notify_in_app ?? true;
  const email = out.notify_email ?? input?.notify_email ?? true;
  if (!partial && !inApp && !email) {
    return { ok: false, error: "Choose at least one way to be notified." };
  }

  return { ok: true, value: out };
}

/**
 * Whether it is this account's morning, and whether that morning has earned a nudge.
 *
 * ⚠️ A WINDOW, NOT A DEADLINE, AND THAT IS WHAT MAKES IT FIRE ONCE A DAY. The cron
 * runs hourly, so asking "is it past 8:30 for them" would be true every hour from
 * breakfast to midnight and would try again on every one of them. Asking "is it
 * BETWEEN 8:30 and 9:30 for them" can only be true for a single hourly tick, whatever
 * their offset — including the half-hour zones (Kolkata, Adelaide), where the tick
 * lands on :30 and 8:30 itself is the hit.
 *
 * That also means a run Blot skips (a deploy, a thin analysis) costs the owner one
 * day and no more: tomorrow's window comes round on its own. Nothing needs to
 * remember that today was missed.
 *
 * ⚠️ THE MORNING AFTER, NEVER THE SAME ONE. Someone who signs up at 7am would
 * otherwise be emailed ninety minutes later about a campaign they just connected, as
 * if Blot had been waiting for them. The account has to predate today's window.
 *
 * The zone is the AD ACCOUNT's (`metadata.ad_account_timezone`), which Meta gives us
 * at connect and we store on every integration row. It is the only timezone Blot
 * knows for someone who has not built an agent, and it is the right one: it is the
 * clock their ad spend already runs on.
 */

import { zoneOffsetMs, isValidTimeZone } from "@/lib/scheduler/zone";

/** Local hour and minute the nudge belongs to. */
export const SEND_HOUR = 8;
export const SEND_MINUTE = 30;
/** How wide the window is, which must be one hour so an hourly cron hits it once. */
export const WINDOW_MINUTES = 60;

const minutesOf = (h, m) => h * 60 + m;
const WINDOW_START = minutesOf(SEND_HOUR, SEND_MINUTE);
const WINDOW_END = WINDOW_START + WINDOW_MINUTES;

/**
 * Is `now` inside this account's morning window.
 *
 * @param {Date} now
 * @param {string} timeZone - IANA zone
 * @returns {boolean}
 */
export function inMorningWindow(now, timeZone) {
  const local = readLocal(now, timeZone);
  if (!local) return false;
  const mins = minutesOf(local.hour, local.minute);
  return mins >= WINDOW_START && mins < WINDOW_END;
}

/**
 * Is this account old enough to be nudged this morning.
 *
 * Compares against the START of today's window in their zone rather than against a
 * fixed number of hours, so "the next morning" means the same thing to someone who
 * signed up at 11pm as to someone who signed up at noon.
 */
export function signedUpBeforeThisMorning(createdAt, now, timeZone) {
  if (!createdAt) return false;
  const created = new Date(createdAt);
  if (Number.isNaN(created.getTime())) return false;

  const nowLocal = readLocal(now, timeZone);
  const createdLocal = readLocal(created, timeZone);
  if (!nowLocal || !createdLocal) return false;

  // A different local calendar day is always earlier than this morning's window,
  // since we already know `now` is inside it.
  const sameDay = nowLocal.year === createdLocal.year
    && nowLocal.month === createdLocal.month
    && nowLocal.day === createdLocal.day;
  if (!sameDay) return created < now;

  // Signed up today: only their own morning would qualify, and it has not been a
  // night yet. Deliberately refused.
  return false;
}

/** Both halves of the timing rule. */
export function isMorningAfterSignup(createdAt, now, timeZone) {
  return inMorningWindow(now, timeZone) && signedUpBeforeThisMorning(createdAt, now, timeZone);
}

/**
 * The wall-clock parts of `date` in `timeZone`.
 *
 * `localDateIn` next door gives the calendar day but not the hour, and the hour is
 * the whole point here. Same technique: shift the instant by the zone's offset and
 * read it back as UTC.
 *
 * ⚠️ An unrecognised zone returns null rather than falling back to UTC, because the
 * failure mode of a fallback is emailing someone in the middle of their night.
 */
function readLocal(date, timeZone) {
  if (!isValidTimeZone(timeZone)) return null;
  try {
    const shifted = new Date(date.getTime() + zoneOffsetMs(timeZone, date));
    return {
      year: shifted.getUTCFullYear(),
      month: shifted.getUTCMonth() + 1,
      day: shifted.getUTCDate(),
      hour: shifted.getUTCHours(),
      minute: shifted.getUTCMinutes(),
    };
  } catch {
    return null;
  }
}

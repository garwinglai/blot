/**
 * Wall-clock time in someone else's timezone, with no date library.
 *
 * A schedule stores what the owner picked — "7:00, weekly, on Tuesday, in
 * America/Los_Angeles" — and the sweeper needs the UTC instant that lands on. The
 * two are not a fixed offset apart: Los Angeles is UTC-8 in January and UTC-7 in
 * July, so a 7am schedule set in winter must still be 7am in summer. Storing the
 * offset would quietly slide an hour twice a year.
 *
 * `Intl.DateTimeFormat` already knows every zone's rules, so the trick is to use it
 * as an oracle rather than ship a tz database.
 */

/**
 * How far ahead of UTC this zone is at this instant, in milliseconds.
 *
 * Renders the instant in the zone, then reads those wall-clock parts back as if
 * they were UTC. The gap between that and the real instant IS the offset, DST
 * included, because the formatter applied the rules for us.
 */
export function zoneOffsetMs(timeZone, date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour12: false,
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    })
      .formatToParts(date)
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, p.value]),
  );
  // ⚠️ `hour12: false` renders midnight as "24" in some environments, which would
  // throw the day off by one. Fold it back to 0 — the date parts are already right.
  const asUtc = Date.UTC(
    +parts.year, +parts.month - 1, +parts.day,
    +parts.hour % 24, +parts.minute, +parts.second,
  );
  return asUtc - date.getTime();
}

/** The calendar date and weekday it is right now in `timeZone`. */
export function localDateIn(timeZone, date) {
  const offset = zoneOffsetMs(timeZone, date);
  const shifted = new Date(date.getTime() + offset);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(), // 0 = Sunday, matching the stored column
  };
}

/**
 * The UTC instant at which `timeZone` reads this exact wall-clock time.
 *
 * ⚠️ TWO PASSES, NOT ONE. The first guess uses the offset in force at the WRONG
 * instant (the wall time read as UTC), which is off by an hour across a DST
 * boundary — precisely the days a scheduler must not slip. The second pass asks
 * again at the corrected instant, which is right on every day of the year.
 *
 * ⚠️ THEN A CHECK, BECAUSE SOME WALL TIMES DO NOT EXIST. On the spring-forward
 * morning the clocks jump 2am → 3am, so nothing ever reads 2:30am. Two passes alone
 * resolve it to 1:30am, an hour BEFORE the time that was asked for, which would send
 * a 2:30 report at 1:30. When the offset at the answer disagrees with the offset the
 * answer was built from, the time fell in the gap — and the first guess is then the
 * instant just after it. So the schedule shifts forward to 3:30am, the convention
 * every calendar app follows, and arrives late once a year rather than early or not
 * at all.
 *
 * The opposite case needs no special handling: on the fall-back morning 1:30am
 * happens twice, and this returns the first one.
 */
export function instantForLocal({ year, month, day, hour, minute }, timeZone) {
  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const wallOffset = zoneOffsetMs(timeZone, new Date(wallAsUtc));
  const firstGuess = wallAsUtc - wallOffset;
  const settledOffset = zoneOffsetMs(timeZone, new Date(firstGuess));
  const answer = wallAsUtc - settledOffset;

  // Round-trip check: does the answer actually read back as the time we asked for?
  if (zoneOffsetMs(timeZone, new Date(answer)) !== settledOffset) return new Date(firstGuess);
  return new Date(answer);
}

/** Add days to a calendar date, without touching times or zones. */
export function addDays({ year, month, day }, count) {
  const d = new Date(Date.UTC(year, month - 1, day));
  d.setUTCDate(d.getUTCDate() + count);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    weekday: d.getUTCDay(),
  };
}

/** Is this a timezone this runtime actually knows? A bad one must never be stored. */
export function isValidTimeZone(timeZone) {
  if (!timeZone || typeof timeZone !== "string") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

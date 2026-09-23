/**
 * How a schedule reads to the person who set it.
 *
 * Shared by the settings list, the create modal and the report email, so the three
 * can never describe the same schedule differently — the sentence someone approves
 * in the modal is the sentence the email repeats back to them.
 *
 * Plain words, no jargon: "Every Tuesday at 7:00 AM" beats any cron expression, and
 * nobody should ever see one of those in this product.
 *
 * ⚠️ OWNER-FACING SURFACES WANT `describeWindow`, NOT `describeSchedule`. The stored `hour` is a
 * DEADLINE and the work starts two hours before it, so a single time misdescribes one end of
 * what actually happens. `describeSchedule` remains the cadence sentence the window is built
 * from, and is the right one only where the raw picked time is the subject.
 */

import { AGENT_LEAD_HOURS } from "./agentDefaults";

export const WEEKDAYS = [
  { value: 0, label: "Sunday" },
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
];

/** Every time the picker offers: on the hour and the half hour, 12-hour labels. */
export const TIME_OPTIONS = Array.from({ length: 48 }, (_, i) => {
  const hour = Math.floor(i / 2);
  const minute = i % 2 ? 30 : 0;
  return { hour, minute, label: formatTime(hour, minute) };
});

/** 7, 0 → "7:00 AM". Midnight and noon read as 12, never 0. */
export function formatTime(hour, minute) {
  const suffix = hour < 12 ? "AM" : "PM";
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h}:${String(minute).padStart(2, "0")} ${suffix}`;
}

/** 1 → "1st", 22 → "22nd". Capped at 28 upstream, but correct for any day. */
export function ordinal(n) {
  const rem100 = n % 100;
  if (rem100 >= 11 && rem100 <= 13) return `${n}th`;
  return `${n}${{ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th"}`;
}

/**
 * The place a schedule keeps time by, named the way a person would name it:
 * "Los Angeles", not "PDT".
 *
 * ⚠️ NOT THE ABBREVIATION. This used to print the short zone name and the first
 * question it got was "what's PDT?" — which is the whole problem with it. Three
 * letters that change with the season ("PST" half the year, "PDT" the other half)
 * ask the reader to already know a convention, to confirm something as basic as
 * which 7am we mean. A city is unambiguous to everyone and never needs a tooltip.
 *
 * The IANA id already carries the city, so this is a read rather than a lookup:
 * "America/Argentina/Buenos_Aires" → "Buenos Aires". Zones with no city in them
 * (UTC, GMT) are already what a person would say, so they pass through.
 */
export function zoneLabel(timeZone) {
  if (!timeZone) return "";
  const city = String(timeZone).split("/").pop();
  return city ? city.replace(/_/g, " ") : timeZone;
}

/**
 * Whether a schedule's zone is worth mentioning to whoever is reading.
 *
 * Almost always it is not: someone set the schedule where they live and is reading
 * it in the same place, so naming the city is noise on every row. It earns its space
 * only when the two differ — the owner travelled, or is checking from another office
 * — which is exactly when "7:00 AM" alone would be misleading.
 */
export function zoneDiffersFromViewer(timeZone) {
  if (!timeZone) return false;
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone !== timeZone;
  } catch {
    return true; // can't tell — say it, since a wrong hour is worse than a long line
  }
}

/**
 * "Every day at 7:00 AM", "Every Tuesday at 7:00 AM", "The 1st of each month at 7:00 AM".
 *
 * @param {object} schedule
 * @param {boolean} [withZone] - name the city the time belongs to. Worth it in the
 *   form (where the owner is confirming what they just set) and in an email (read
 *   anywhere, hours later); noise on a list row the owner is scanning at home.
 */
/**
 * "6:00 and 8:00 AM" — the window a report lands in, as one phrase.
 *
 * ⚠️ THE OWNER'S TIME IS THE END OF THE WINDOW, NOT THE START. `hour` is the deadline they
 * picked; the run begins AGENT_LEAD_HOURS earlier because a report takes minutes and the sweep
 * is a queue (see nextRunAt). So the honest promise is a range ending when they asked, and every
 * surface says the range rather than a single time that would be wrong at one end or the other.
 *
 * ⚠️ ONE MERIDIEM WHEN BOTH HALVES SHARE IT. "6:00 AM and 8:00 AM" is how a form reads, not how
 * a person speaks, and the doubled AM is the kind of small noise that makes a product feel
 * automated. It is kept when the window crosses noon or midnight, where dropping it would be
 * ambiguous rather than tidy.
 */
export function windowPhrase(hour = 7, minute = 0) {
  const startHour = ((Number(hour) - AGENT_LEAD_HOURS) % 24 + 24) % 24;
  const start = formatTime(startHour, minute);
  const end = formatTime(Number(hour), minute);
  const sameHalf = start.slice(-2) === end.slice(-2);
  return `${sameHalf ? start.slice(0, -3) : start} and ${end}`;
}

/**
 * "daily, 6:00 to 8:00 AM" — the same fact with the words taken out.
 *
 * For places with one line and no room to spend on grammar: the plan footer's pill sits beside
 * the button that launches the campaign, and a full sentence there pushed the button around and
 * read as a paragraph nobody scans. The long form still exists for the modal, where the owner is
 * deciding rather than glancing, and for the accessible name, which should stay a sentence.
 */
export function describeWindowShort(schedule) {
  if (!schedule?.cadence) return "";
  const { hour = 7, minute = 0 } = schedule;
  // "and" becomes "to": a range reads shorter and less formal without the conjunction.
  return `${shortCadence(schedule)}, ${windowPhrase(hour, minute).replace(" and ", " to ")}`;
}

/**
 * "daily", "Tuesdays", "the 1st" — how often, as a phrase that follows a verb.
 *
 * ⚠️ IT READS AS AN ADVERB, NOT A SENTENCE OPENER, so a caller can put its own verb in front
 * ("Monitor daily") without the words fighting. That is why "daily" is lower case while
 * "Tuesdays" keeps its capital: one is a plain adverb and the other is a name.
 */
export function shortCadence(schedule) {
  const { cadence, weekday, day_of_month: dayOfMonth } = schedule || {};
  if (cadence === "weekly") {
    const day = WEEKDAYS.find((d) => d.value === weekday)?.label;
    return day ? `${day}s` : "weekly";
  }
  if (cadence === "monthly") return dayOfMonth ? `the ${ordinal(dayOfMonth)}` : "monthly";
  return "daily";
}

/**
 * "Every day between 6:00 and 8:00 AM" — the sentence the owner reads everywhere.
 *
 * Shares `describeSchedule`'s cadence wording so a schedule cannot be described two ways, and
 * takes the same `withZone` option for the same reason.
 */
export function describeWindow(schedule, { withZone = false } = {}) {
  if (!schedule?.cadence) return "";
  const { hour = 7, minute = 0, timezone } = schedule;
  const when = describeSchedule(schedule, { withZone: false })
    .replace(` at ${formatTime(hour, minute)}`, ` between ${windowPhrase(hour, minute)}`);
  return withZone && timezone ? `${when}, ${zoneLabel(timezone)} time` : when;
}

export function describeSchedule(schedule, { withZone = false } = {}) {
  if (!schedule?.cadence) return "";
  const { cadence, weekday, day_of_month: dayOfMonth, hour = 7, minute = 0, timezone } = schedule;
  const at = `at ${formatTime(hour, minute)}`;

  let when = "";
  if (cadence === "daily") when = `Every day ${at}`;
  else if (cadence === "weekly") {
    const day = WEEKDAYS.find((d) => d.value === weekday)?.label;
    when = day ? `Every ${day} ${at}` : `Every week ${at}`;
  } else if (cadence === "monthly") {
    when = dayOfMonth ? `The ${ordinal(dayOfMonth)} of each month ${at}` : `Monthly ${at}`;
  }

  return withZone && timezone ? `${when}, ${zoneLabel(timezone)} time` : when;
}

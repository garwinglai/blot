/**
 * How a schedule reads to the person who set it.
 *
 * Shared by the settings list, the create modal and the report email, so the three
 * can never describe the same schedule differently — the sentence someone approves
 * in the modal is the sentence the email repeats back to them.
 *
 * Plain words, no jargon: "Every Tuesday at 7:00 AM" beats any cron expression, and
 * nobody should ever see one of those in this product.
 */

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
 * The zone's short name as a person would say it ("PST", "GMT+9").
 *
 * Resolved against a real instant because the abbreviation itself moves with the
 * season: the same schedule is PST in January and PDT in July, and showing the wrong
 * one would make a correct schedule look an hour off.
 */
export function zoneLabel(timeZone, at = new Date()) {
  if (!timeZone) return "";
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "short" })
      .formatToParts(at)
      .find((p) => p.type === "timeZoneName")?.value || timeZone;
  } catch {
    return timeZone;
  }
}

/**
 * "Every day at 7:00 AM", "Every Tuesday at 7:00 AM", "The 1st of each month at 7:00 AM".
 *
 * @param {object} schedule
 * @param {boolean} [withZone] - append the zone, for surfaces read outside the app
 */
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

  return withZone && timezone ? `${when} ${zoneLabel(timezone)}` : when;
}

/**
 * Timezone-aware date rendering for anything shown to the user or to Blot.
 *
 * The server runs in UTC (production), so formatting a date with the server's clock reads a day
 * off for users in earlier zones (an evening action becomes "tomorrow"/"yesterday"). Every
 * human-facing date must be rendered in the USER's IANA timezone, captured in the browser and
 * passed through the request. `timeZone` is an IANA name (e.g. "America/Los_Angeles"); when null
 * we fall back to the server zone — keep callers passing the user's zone.
 */

const DEFAULT_DATE_OPTS = { month: "short", day: "numeric" };
const MS_PER_DAY = 86400000;

/** UTC calendar day (YYYY-MM-DD) for a Date or date-ish input. */
export function isoDay(d) {
  return new Date(d).toISOString().slice(0, 10);
}

/** Add n days to a YYYY-MM-DD string, returning YYYY-MM-DD in UTC. */
export function addUtcDays(dayStr, n) {
  return isoDay(new Date(new Date(`${dayStr}T00:00:00Z`).getTime() + n * MS_PER_DAY));
}

/** Absolute calendar date in the user's zone, e.g. "Jun 25" (or "Jun 25, 2026" with year opts). */
export function formatDate(date, timeZone = null, opts = DEFAULT_DATE_OPTS) {
  if (date == null) return null;
  return new Date(date).toLocaleDateString("en-US", { ...opts, ...(timeZone ? { timeZone } : {}) });
}

/** The "TODAY" anchor line that grounds Blot's date reasoning, rendered in the user's zone. */
export function buildTodayLine(timeZone = null, now = new Date()) {
  const dateStr = now.toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    ...(timeZone ? { timeZone } : {}),
  });
  return `TODAY: ${dateStr}`;
}

/**
 * Elapsed-time phrasing — "just now" / "about 3h ago" / "yesterday" / "5 days ago". A duration is
 * timezone-agnostic, so this is the safe way to say WHEN something happened (vs slicing a UTC
 * timestamp into a date, which is off by one across zones).
 */
export function relativeTime(date, nowMs = Date.now()) {
  if (!date) return "";
  const mins = (nowMs - new Date(date).getTime()) / 60000;
  if (mins < 1) return "just now";
  if (mins < 60) return `${Math.round(mins)} min ago`;
  const h = mins / 60;
  if (h < 24) return `about ${Math.round(h)}h ago`;
  const days = Math.round(h / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

// Absolute date + time in the viewer's own timezone (the browser's), no seconds — e.g.
// "Jul 1, 2026, 10:42 PM". Used where an exact timestamp is clearer than "2 days ago".
export function formatDateTime(date) {
  if (!date) return "";
  return new Date(date).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Whole days elapsed since `at` (a Date, ISO string, or epoch ms), floored, never negative.
 * Null when `at` is missing/unparseable. The duration is timezone-agnostic, so this is the
 * safe "how long ago, in days" used across the analyzer's continuity ledgers.
 */
export function daysSince(at, nowMs = Date.now()) {
  if (!at) return null;
  const t = typeof at === "number" ? at : Date.parse(at);
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((nowMs - t) / 86400000));
}

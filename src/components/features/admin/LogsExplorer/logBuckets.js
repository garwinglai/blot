// Bucket event-log rows into an ordered daily series for the volume chart.
// One entry per calendar day (UTC) across the window, so quiet days render as
// gaps rather than collapsing the axis. Levels fold to three series; "debug"
// (rare, and off by policy for this table) counts under info.
const LEVELS = ["error", "warn", "info"];

export function buildDailySeries(rows, days, now = new Date()) {
  const base = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const keys = [];
  for (let i = days - 1; i >= 0; i--) keys.push(new Date(base - i * 86400000).toISOString().slice(0, 10));

  const byKey = Object.fromEntries(
    keys.map((k) => [k, { key: k, label: labelFor(k), error: 0, warn: 0, info: 0, total: 0 }]),
  );

  for (const r of rows || []) {
    const k = (r.created_at || "").slice(0, 10);
    const bucket = byKey[k];
    if (!bucket) continue;
    const level = LEVELS.includes(r.level) ? r.level : "info";
    bucket[level] += 1;
    bucket.total += 1;
  }

  return keys.map((k) => byKey[k]);
}

// "Jul 9" — formatted from the UTC calendar date, never sliced into local time.
function labelFor(ymd) {
  return new Date(`${ymd}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

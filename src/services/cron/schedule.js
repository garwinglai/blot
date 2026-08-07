/**
 * The scheduled jobs Blot runs — mirrored from vercel.json, in ONE place.
 *
 * This used to live inline in the admin health page, which is how `grant-credit-cycles`
 * ended up missing from it: vercel.json had seven crons, the admin view listed six, and
 * the one it forgot was the one that hands out credits. A schedule the team reads should
 * never be a second, hand-maintained copy of the schedule the platform runs.
 *
 * `graceMinutes` is how long after its cadence a job may stay silent before we call it
 * LATE. Set per job rather than derived (a blanket "2x the interval" is far too tight
 * for a weekly job and absurdly loose for a monthly one), and generous enough that a
 * slow run or a slipped schedule doesn't cry wolf.
 */

export const CRON_SCHEDULE = [
  {
    path: "sync-metrics",
    cadence: "Daily · 6am UTC",
    role: "Pulls Meta metrics into the ledger, measures past moves",
    graceMinutes: 36 * 60,
  },
  {
    path: "monitor-campaign-plans",
    cadence: "Daily · 7:30am UTC",
    role: "Watch engine + stale-data backstop",
    graceMinutes: 36 * 60,
  },
  {
    path: "grant-credit-cycles",
    cadence: "Daily · 4:15am UTC",
    role: "Monthly credit drip for longer billing terms",
    graceMinutes: 36 * 60,
  },
  {
    path: "sync-ad-review",
    cadence: "Hourly",
    role: "Meta ad-approval polling",
    graceMinutes: 3 * 60,
  },
  {
    path: "sync-audience-matching",
    cadence: "Every 15 min",
    role: "Custom-audience match status",
    graceMinutes: 60,
  },
  {
    path: "sync-pixel-health",
    cadence: "Weekly · Mon 5am UTC",
    role: "Pixel event freshness",
    graceMinutes: 9 * 24 * 60,
  },
  {
    path: "aggregate-benchmarks",
    cadence: "Monthly · 1st 3am UTC",
    role: "Cross-account benchmark rollup",
    graceMinutes: 34 * 24 * 60,
  },
];

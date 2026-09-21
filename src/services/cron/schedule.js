/**
 * The scheduled jobs Blot runs — mirrored from vercel.json, in ONE place.
 *
 * This used to live inline in the admin health page, which is how `grant-credit-cycles`
 * ended up missing from it: vercel.json had seven crons, the admin view listed six, and
 * the one it forgot was the one that hands out credits. A schedule the team reads should
 * never be a second, hand-maintained copy of the schedule the platform runs.
 *
 * ⚠️ TWO JOBS, DELIBERATELY. Eight crons were removed in the 2026-09 cleanup, and the
 * survivors have one thing in common: nobody is watching when they matter. A build
 * stranded by a closed laptop and an ad sitting in Meta review both happen while the
 * owner is away, and neither is recoverable by anything the owner could click.
 *
 * Everything else moved to where the work is actually wanted:
 *   - monitoring is the owner's own scheduler (opt-in, paid, per campaign)
 *   - credit cycles and referral payouts are granted lazily when credits are read
 *   - campaign status and Meta tokens refresh on the read path, on demand
 * A timer is now the last resort, not the default.
 *
 * `graceMinutes` is how long after its cadence a job may stay silent before we call it
 * LATE. Set per job rather than derived (a blanket "2x the interval" is far too tight
 * for a weekly job and absurdly loose for a monthly one), and generous enough that a
 * slow run or a slipped schedule doesn't cry wolf.
 */

export const CRON_SCHEDULE = [
  {
    path: "sync-ad-review",
    cadence: "Hourly",
    role: "Meta ad-approval polling — did the launch go through",
    graceMinutes: 3 * 60,
  },
  {
    path: "resume-creative-builds",
    cadence: "Every 10 min",
    role: "Finishes ad builds stranded by a closed tab",
    graceMinutes: 60,
  },
  {
    // Offset off the :00/:05 marks so its log lines don't interleave with the other
    // two, which makes reading a morning's sweep in the Vercel log far easier.
    path: "run-campaign-schedules",
    cadence: "Every 5 min",
    role: "Runs the reports owners scheduled themselves",
    graceMinutes: 30,
  },
];

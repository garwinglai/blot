/**
 * The scheduled jobs Blot runs — mirrored from vercel.json, in ONE place.
 *
 * This used to live inline in the admin health page, which is how `grant-credit-cycles`
 * ended up missing from it: vercel.json had seven crons, the admin view listed six, and
 * the one it forgot was the one that hands out credits. A schedule the team reads should
 * never be a second, hand-maintained copy of the schedule the platform runs.
 *
 * ⚠️ FOUR JOBS, DELIBERATELY. Eight crons were removed in the 2026-09 cleanup, and the
 * survivors have one thing in common: nobody is watching when they matter. A build
 * stranded by a closed laptop, an ad sitting in Meta review, a report the owner asked
 * for at 7am and the first analysis Blot runs unprompted all happen while the owner is
 * away, and none is recoverable by anything the owner could click.
 *
 * ⚠️ `lifecycle-emails` IS A CATEGORY, NOT A JOB. A second thing Blot says on its own
 * initiative belongs inside it rather than in a fifth entry here — the point of
 * holding the surface at four is that adding a sender should not mean adding a timer.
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
    role: "Meta ad-approval polling, and the spend watch: critical problems on live campaigns, emailed",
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
  {
    // Also offset, at :15. Hourly is enough: nothing it sends needs a precise
    // minute, it needs the right MORNING, and each sender owns an hour-wide window
    // so an hourly tick hits it exactly once.
    path: "lifecycle-emails",
    cadence: "Hourly",
    role: "Emails Blot sends on its own initiative — the first-morning analysis",
    graceMinutes: 3 * 60,
  },
];

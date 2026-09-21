/**
 * The scheduler sweep — the owner's own monitoring, on their clock.
 *
 * Every five minutes it takes the schedules that have come due, runs each one's
 * report, and stops. Anything it did not reach stays due and the next sweep picks it
 * up, so a busy morning drains itself over successive runs rather than blowing the
 * function ceiling. Same shape as resume-creative-builds, and for the same reason.
 *
 * ⚠️ WHY A DRAIN AND NOT A FAN-OUT. One analysis is a live Meta read plus the most
 * expensive LLM call in the app, so a handful fills the 300s budget. Firing a request
 * per schedule and not awaiting it would be faster and wrong: Vercel freezes a
 * function the moment it returns, so the detached work dies mid-flight. Real
 * parallelism here needs a durable queue, and the signal to build one is concrete —
 * when a morning's schedules stop clearing inside the hour, this drains about 36 an
 * hour and it is time to move.
 *
 * ⚠️ THIS IS THE ONLY THING WATCHING A CAMPAIGN. The nightly sweep over every live
 * plan was removed; monitoring is opt-in now. So a failure here is not a degraded
 * feature, it is silence where the owner is paying for attention — hence the
 * heartbeat on every run, including the empty ones.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { recordCronRun } from "@/services/cron/heartbeat";
import { isAuthorizedCron } from "@/lib/utils/cronAuth";
import { claimDueSchedules } from "@/services/scheduler/claimDueSchedules";
import { runSchedule } from "@/services/scheduler/runSchedule";
import { alertOps, isDegradedRun } from "@/services/analysis/monitor/monitorReliability";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * ⚠️ ONE REPORT PER SWEEP, MEASURED RATHER THAN GUESSED. A full run timed live on
 * 2026-09-21 took 277 SECONDS — 118s of it the model, the rest a live Meta read, the
 * landing-page audit and the PageSpeed wait. That is very nearly the whole 300s
 * function ceiling, so "three per run" was fiction: the second would have been
 * started with no budget left and killed mid-analysis, after its credit was spent.
 *
 * It also has to be the CLAIM limit, not just the loop limit. Claiming three and
 * running one would leave two rows claimed and unprocessed, stuck until their lease
 * expired twenty minutes later — a delay invented by the sweep itself.
 *
 * So: one claimed, one run, and a backlog drains one per sweep. At a 5-minute
 * cadence that is ~12 reports an hour. THAT is the number to compare against a busy
 * morning when deciding it is time for a durable queue — not the 36 an untimed guess
 * suggested. Raise this the day a report gets materially faster, not before.
 */
const MAX_PER_RUN = 1;
// What one report is assumed to need. Kept as an explicit guard so that raising
// MAX_PER_RUN can never silently start a report the budget cannot finish.
const WORST_CASE_REPORT_MS = 280 * 1000;
// maxDuration is 300s; leave room to write the finishing state and the heartbeat.
const FUNCTION_BUDGET_MS = 290 * 1000;

export async function GET(request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startedAt = Date.now();
  const admin = createAdminClient();
  const errors = [];
  const outcomes = { ok: 0, skipped: 0, paused: 0, failed: 0 };
  let processed = 0;

  try {
    const due = await claimDueSchedules(admin, { limit: MAX_PER_RUN });

    for (const schedule of due) {
      // The first report always runs — a sweep that claimed work and did none of it
      // is the worst outcome. Any further one has to fit in what is left.
      if (processed > 0 && Date.now() - startedAt + WORST_CASE_REPORT_MS > FUNCTION_BUDGET_MS) break;
      try {
        const { status } = await runSchedule(admin, schedule);
        outcomes[status] = (outcomes[status] || 0) + 1;
        processed++;
      } catch (err) {
        // The inner run already guards itself; this is the belt to that braces. One
        // owner's broken campaign must never cost everyone else their morning.
        console.error(`[scheduler] schedule ${schedule.id} threw:`, err?.message);
        errors.push({ scheduleId: schedule.id, error: err?.message });
        outcomes.failed++;
        // Release the lease by hand — the run that owned it didn't get to.
        await admin
          .from("campaign_schedules")
          .update({ claimed_at: null, last_run_status: "failed", last_error: String(err?.message || "").slice(0, 500) })
          .eq("id", schedule.id);
      }
    }
  } catch (err) {
    // Couldn't even work out what was due. Page the team: this is not a degraded
    // feature, it is every scheduled report silently not arriving.
    console.error("[scheduler] sweep failed:", err?.message);
    await alertOps(`scheduler sweep FAILED: ${err?.message}`);
    await recordCronRun({ name: "run-campaign-schedules", startedAt, ok: false, errors: [err?.message] });
    return NextResponse.json({ ok: false, error: err?.message }, { status: 500 });
  }

  // A large share of per-schedule failures is systemic (Meta down, a bad deploy),
  // not one owner's odd campaign. Worth a person looking before tomorrow morning.
  if (isDegradedRun({ processed, errorCount: errors.length })) {
    await alertOps(`scheduler degraded: ${errors.length} of ${processed} reports errored`, { context: outcomes });
  }

  await recordCronRun({
    name: "run-campaign-schedules",
    startedAt,
    processed,
    idle: processed === 0,
    errors,
    details: outcomes,
  });

  return NextResponse.json({ ok: true, processed, ...outcomes, errors });
}

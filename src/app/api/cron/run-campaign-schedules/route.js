/**
 * The scheduler sweep — the owner's own monitoring, on their clock.
 *
 * Every five minutes it takes the schedules that have come due, runs each one's
 * report, and stops. Anything it did not reach stays due and the next sweep picks it
 * up, so a busy morning drains itself over successive runs rather than blowing the
 * function ceiling. Same shape as resume-creative-builds, and for the same reason.
 *
 * ⚠️ WHY A DRAIN AND NOT A FAN-OUT. One analysis is a live Meta read plus the most
 * expensive LLM call in the app — 277 seconds, measured — so only a couple fit in one
 * invocation. Firing a request per schedule and not awaiting it would be faster and
 * wrong: Vercel freezes a function the moment it returns, so the detached work dies
 * mid-flight. Real parallelism needs a durable queue (Vercel Queues), and the signal
 * to build one is concrete: this clears about 24 reports an hour, so when a single
 * hour's schedules stop clearing inside that hour, it is time to move.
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
import { armWaitingAgents } from "@/services/scheduler/armWaitingAgents";
import { runSchedule } from "@/services/scheduler/runSchedule";
import { alertOps, isDegradedRun } from "@/services/analysis/monitor/monitorReliability";

export const runtime = "nodejs";
/**
 * ⚠️ 800, NOT 300. 300 is the platform DEFAULT, not the Pro maximum — Pro allows 800s
 * on fluid compute, generally available. A measured report takes 277s, so at 300 a
 * single normal run finished with 23 seconds to spare and any slow morning would have
 * been killed mid-analysis, after its credit was spent. 800 turns that from a coin
 * flip into ~3x headroom, and lets a second report run in the same sweep.
 *
 * It costs nothing to raise: fluid compute bills active CPU and provisioned memory,
 * and pauses billing while the function waits on I/O — which is most of a report,
 * since the model call and the page audit are both waiting. A longer ceiling permits
 * a longer run, it does not buy one.
 */
export const maxDuration = 800;

/**
 * ⚠️ TWO REPORTS PER SWEEP, MEASURED RATHER THAN GUESSED. A full run timed live on
 * 2026-09-21 took 277 SECONDS — 118s of it the model, the rest a live Meta read, the
 * landing-page audit and the PageSpeed wait. Two fit inside the 800s ceiling with
 * room to spare; three do not.
 *
 * This is the CLAIM limit, not just the loop limit: claiming more than the sweep can
 * run would leave the extras claimed and unprocessed, stuck until their lease expired
 * twenty minutes later — a delay invented by the sweep itself. Two claimed, two run,
 * and the guard below still refuses to start the second unless the budget covers it.
 */
const MAX_PER_RUN = 2;
// What one report is assumed to need, from the measured 277s. An explicit guard, so
// raising MAX_PER_RUN can never silently start a report the budget cannot finish.
const WORST_CASE_REPORT_MS = 280 * 1000;
// maxDuration is 800s; leave room to write the finishing state and the heartbeat.
const FUNCTION_BUDGET_MS = 790 * 1000;

export async function GET(request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startedAt = Date.now();
  const admin = createAdminClient();
  const errors = [];
  const outcomes = { ok: 0, skipped: 0, paused: 0, failed: 0 };
  let processed = 0;
  let waiting = { checked: 0, armed: 0, expired: 0, nudged: 0 };

  /**
   * ⚠️ BEFORE THE CLAIM, DELIBERATELY. An owner who took their campaign live in Ads Manager at
   * 05:50 should still get their 06:00 report, and arming them after the claim would make them
   * wait for tomorrow. It is cheap enough to sit in front of the queue: one Graph call per owner
   * whose window is minutes away, no credits, no model.
   *
   * ⚠️ AND IT NEVER PAGES. A failure to arm is a missed morning for somebody, not the whole
   * feature silently dead, so it is logged and the reports carry on. The catch below is for the
   * queue itself and must keep that meaning.
   */
  try {
    waiting = await armWaitingAgents(admin);
  } catch (err) {
    console.error("[scheduler] arming waiting agents failed:", err?.message);
    errors.push({ stage: "arm-waiting", error: err?.message });
  }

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
    // Arming is work even when no report ran, so a tick that only woke somebody's agent is
    // not an idle one. Without this the heartbeat would call a productive sweep quiet.
    idle: processed === 0 && waiting.armed === 0 && waiting.expired === 0 && waiting.nudged === 0,
    errors,
    details: { ...outcomes, waiting },
  });

  return NextResponse.json({ ok: true, processed, ...outcomes, waiting, errors });
}

/**
 * Lifecycle email sweep — the things Blot says to an owner on its own initiative,
 * because the moment for them arrives whether or not anyone opens the app.
 *
 * ⚠️ A TIMER IS THE LAST RESORT HERE, AND THIS IS ONE OF THE CASES IT IS FOR. The
 * 2026-09 cleanup deleted eight crons on one rule: a cron is only right when the
 * trigger is the passage of time AND nobody is watching. The owner this sweep exists
 * for is, by definition, not opening the app — so the read-path trick that replaced
 * the credit-cycle cron cannot reach them.
 *
 * ⚠️ HOURLY IS ENOUGH, deliberately unlike the scheduler's five minutes. Nothing here
 * needs to land at a precise minute; it needs to land on the right MORNING, and the
 * window each sender owns is an hour wide so an hourly tick hits it exactly once. See
 * activationWindow.js.
 *
 * ⚠️ NAMED FOR THE CATEGORY, NOT FOR ITS FIRST JOB. Activation is one sender. A second
 * lifecycle email belongs here rather than in a fifth cron entry — the whole point of
 * keeping the surface at four is that adding a job should not mean adding a timer.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { recordCronRun } from "@/services/cron/heartbeat";
import { isAuthorizedCron } from "@/lib/utils/cronAuth";
import { findDueAccounts } from "@/services/activation/findDueAccounts";
import { runActivation } from "@/services/activation/runActivation";
import { sendTrialEndedEmails } from "@/services/trialEnded/sendTrialEndedEmails";

// ⚠️ recordCronRun takes { name, startedAt, ok, errors }. This route used to pass { job, level,
// detail }, which it ignores: every heartbeat logged as "undefined", and a failed sweep as ok.
const CRON_NAME = "lifecycle-emails";
// A trial-ended sweep that threw is a per-item failure: the activation sends still ran.
const trialErrors = (trial) => (trial?.error ? [`trial-ended sweep: ${trial.error}`] : []);

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * ⚠️ 800, NOT 300. 300 is the platform default; Pro allows 800s on fluid compute. An
 * activation run IS a full analysis, measured at 277 seconds, so the same arithmetic
 * as the scheduler applies: two fit, three do not.
 */
export const maxDuration = 800;

/** Two analyses per sweep, from the measured 277s against the 800s ceiling. */
const MAX_PER_RUN = 2;
const WORST_CASE_MS = 280 * 1000;
const BUDGET_MS = 790 * 1000;

export async function GET(request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startedAt = Date.now();
  const admin = createAdminClient();
  // `dry=1` analyses and reports what it WOULD send without sending it. The only way
  // to exercise this against real accounts without mailing a stranger.
  const dryRun = new URL(request.url).searchParams.get("dry") === "1";

  // Second sender: the day a free trial ends, say what stops. Cheap (no AI), so it runs
  // before the activation analyses and can never be starved by their time budget.
  const trial = await sendTrialEndedEmails(admin, { dryRun }).catch((err) => {
    console.error("[cron:lifecycle-emails] trial-ended sweep failed:", err?.message);
    return { sent: [], error: err?.message };
  });
  const trialSent = dryRun ? (trial.wouldSend || []).length : trial.sent.length;

  let due = [];
  try {
    due = await findDueAccounts(admin, { limit: MAX_PER_RUN });
  } catch (err) {
    console.error("[cron:lifecycle-emails] sweep failed:", err?.message);
    await recordCronRun({ name: CRON_NAME, startedAt, ok: false, errors: [err?.message] });
    return NextResponse.json({ error: "sweep failed" }, { status: 500 });
  }

  // ⚠️ THE HEARTBEAT FIRES ON EMPTY RUNS TOO. Most runs are empty by design, and a
  // job that only reports when it has work is indistinguishable from a job that has
  // stopped — which is how the health page learns to be ignored.
  if (due.length === 0) {
    await recordCronRun({
      name: CRON_NAME, startedAt, processed: 0, idle: trialSent === 0 && !trial.error,
      errors: trialErrors(trial), details: { trial_ended: trialSent, dry_run: dryRun },
    });
    return NextResponse.json({ processed: 0, idle: trialSent === 0, trialEnded: trial });
  }

  const results = [];
  for (const account of due) {
    // Refuse to START a run the remaining budget cannot finish: being killed mid-
    // analysis spends Blot's money and leaves the owner nothing.
    if (results.length > 0 && Date.now() - startedAt + WORST_CASE_MS > BUDGET_MS) break;
    try {
      const out = await runActivation(admin, account, { dryRun });
      results.push({ userId: account.userId, campaign: account.campaign?.name, ...out });
    } catch (err) {
      // The inner belt. runActivation guards itself; one broken account must never
      // cost the others their morning.
      console.error(`[activation] unhandled for ${account.userId}:`, err?.message);
      results.push({ userId: account.userId, status: "failed", error: err?.message });
    }
  }

  const sent = results.filter((r) => r.status === "sent").length;
  const failed = results.filter((r) => r.status === "failed").length;
  await recordCronRun({
    name: CRON_NAME, startedAt, processed: results.length,
    errors: [...trialErrors(trial), ...results.filter((r) => r.status === "failed")],
    details: { sent, not_sent: results.length - sent, trial_ended: trialSent, dry_run: dryRun },
  });

  return NextResponse.json({ processed: results.length, sent, failed, dryRun, results, trialEnded: trial });
}

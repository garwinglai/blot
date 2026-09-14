/**
 * Video job sweeper.
 *
 * The turn that ordered a clip waits for it (see runFalOpQueued) and finishes the ad itself
 * whenever Fal is quick. This is the answer to "Fal was slow": the request ran out of time,
 * the clip carried on rendering, and somebody still has to collect it.
 *
 * Same shape and the same reason as resume-creative-builds — an owner-driven fast path plus a
 * cron that covers the case where nobody is waiting any more.
 *
 * ⚠️ Without this the hand-off is a leak, not a fix. A queued job we never collect is a clip
 * Fal rendered and billed us for, sitting behind a request_id nobody reads — which is the
 * original bug with more steps. Collecting is also what earns the charge: a job Fal reports
 * as failed is refunded here, minutes after the turn that reserved it.
 *
 * Cost control: collecting spends no generation money (the render is already paid for), so the
 * bound here is wall-clock — each collect downloads a clip, burns text with ffmpeg and uploads
 * it, which is seconds not minutes. A backlog drains over successive runs.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { recordCronRun } from "@/services/cron/heartbeat";
import { isAuthorizedCron } from "@/lib/utils/cronAuth";
import { readVideoJobs, renderingJobs, VIDEO_JOBS_KEY } from "@/lib/ads/creative/videoJobs";
import { collectVideoJob } from "@/services/creative/collectVideoJob";

export const runtime = "nodejs";
export const maxDuration = 300;

// Each collect is a download + an ffmpeg pass + an upload. Six per run keeps the worst case
// inside the function budget.
const MAX_JOBS_PER_RUN = 6;
// Stop STARTING a collect past this point so the one in flight can finish.
const TIME_BUDGET_MS = 4 * 60 * 1000;
/**
 * Don't touch a job the submitting turn may still be waiting on.
 *
 * ⚠️ Two collectors on one job would burn the words twice and store two copies. The in-turn
 * wait is bounded (REFERENCE_VIDEO_BUDGET_MS, 200s), so anything older than that is nobody's.
 */
const OWNED_BY_THE_TURN_MS = 4 * 60 * 1000;

export async function GET(request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startedAt = Date.now();
  const supabase = createAdminClient();
  const errors = [];
  let collected = 0;
  let stillRendering = 0;
  let failed = 0;

  try {
    // Narrow in SQL to conversations that hold a job at all; the status and age checks need
    // the parsed metadata and happen below.
    const { data: rows, error } = await supabase
      .from("conversations")
      .select("id, user_id, metadata, updated_at")
      .not(`metadata->${VIDEO_JOBS_KEY}`, "is", null)
      .order("updated_at", { ascending: true })
      .limit(200);
    if (error) throw new Error(error.message);

    const now = Date.now();
    const due = [];
    for (const row of rows || []) {
      for (const job of renderingJobs(readVideoJobs(row))) {
        const startedMs = job.created_at ? new Date(job.created_at).getTime() : 0;
        if (startedMs && now - startedMs < OWNED_BY_THE_TURN_MS) continue;
        due.push({ conversationId: row.id, userId: row.user_id, job });
      }
    }

    for (const item of due.slice(0, MAX_JOBS_PER_RUN)) {
      if (Date.now() - startedAt > TIME_BUDGET_MS) break;
      try {
        const out = await collectVideoJob({
          supabase,
          userId: item.userId,
          conversationId: item.conversationId,
          job: item.job,
        });
        if (out.status === "done") collected += 1;
        else if (out.status === "failed") failed += 1;
        else stillRendering += 1;
      } catch (err) {
        // One bad job must not stop the sweep — the next run picks it up again.
        errors.push(`${item.job.request_id}: ${err?.message}`);
      }
    }

    await recordCronRun({
      name: "collect-video-jobs",
      startedAt,
      ok: true,
      processed: collected,
      idle: due.length === 0,
      errors,
      details: { due: due.length, collected, still_rendering: stillRendering, failed },
    });
    return NextResponse.json({ due: due.length, collected, stillRendering, failed, errors });
  } catch (err) {
    await recordCronRun({
      name: "collect-video-jobs",
      startedAt,
      ok: false,
      errors: [err?.message || "sweep failed"],
    });
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}

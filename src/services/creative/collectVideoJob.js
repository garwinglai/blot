/**
 * Collect a clip that finished after the turn that ordered it.
 *
 * The second half of `runFalOpQueued`. A render regularly outlives its request — Fal's queue
 * depth is not ours to control — so the turn hands the job off and this finishes the ad:
 * fetch the authoritative result, burn the approved words, persist the clip, and mark the job.
 *
 * ## Two rules that decide whether this costs money
 *
 * 1. PENDING IS NOT FAILED. A clip we cannot reach right now is still rendering, and refunding
 *    it would give back credits for a clip Fal has already billed us for — and the sweeper
 *    would never look at it again. Only Fal saying so makes a job failed.
 * 2. THE WORDS COME OFF THE JOB. The owner approved a shot WITH a hook on it, and the job is
 *    the only thing left that remembers them by the time this runs.
 */

import { collectFalOp, extractVideoUrl, refundForOp } from "@/services/fal/run";
import { addLines } from "@/lib/ads/creative/renderVideo";
import { persistGeneratedVideo } from "@/services/assets/persistGeneratedVideo";
import { JOB_STATUS, persistVideoJobs } from "@/lib/ads/creative/videoJobs";
import { randomUUID } from "crypto";

/**
 * @param {Object} args
 * @param {Object} args.supabase — an ADMIN client when called from cron (no user session).
 * @param {string} args.userId @param {string} args.conversationId
 * @param {Object} args.job — a normalized job from videoJobs.
 * @returns {Promise<{status:"done"|"pending"|"failed", url?:string, error?:string}>}
 */
export async function collectVideoJob({ supabase, userId, conversationId, job }) {
  const outcome = await collectFalOp({ slug: job.slug, requestId: job.request_id });
  if (outcome.status === "pending") return { status: "pending" };

  const mark = async (patch) => {
    await persistVideoJobs({
      supabase, userId, conversationId,
      jobs: [{ ...job, ...patch, collected_at: new Date().toISOString() }],
    });
  };

  if (outcome.status === "failed") {
    // Fal itself says this render is dead, so the credits go back.
    await refundForOp({
      op: job.op, slug: job.slug,
      input: { duration: job.duration_sec || undefined },
      meter: { userId, metadata: { source: "video_job_sweep", request_id: job.request_id } },
      reservedSplit: job.reserved,
    });
    await mark({ status: JOB_STATUS.FAILED, error: outcome.error || "The render failed." });
    return { status: "failed", error: outcome.error };
  }

  const rawUrl = extractVideoUrl(outcome.data);
  if (!rawUrl) {
    // Completed with nothing usable in it. Treat as failed so the charge comes back, rather
    // than leaving the job rendering forever.
    await refundForOp({
      op: job.op, slug: job.slug,
      input: { duration: job.duration_sec || undefined },
      meter: { userId, metadata: { source: "video_job_sweep", request_id: job.request_id } },
      reservedSplit: job.reserved,
    });
    await mark({ status: JOB_STATUS.FAILED, error: "The render came back empty." });
    return { status: "failed", error: "The render came back empty." };
  }

  // The words the owner approved, burned by the SAME code the in-turn path uses. Degrades to
  // a wordless clip rather than losing a paid render (see addLines).
  const withText = await addLines({ ok: true, url: rawUrl }, {
    lines: job.lines,
    ...(job.text_color ? { textColor: job.text_color } : {}),
  });

  const id = randomUUID();
  const persisted = await persistGeneratedVideo({
    supabase, userId, conversationId, id,
    sourceUrl: withText.url || rawUrl,
    ...(withText.buffer ? { buffer: withText.buffer } : {}),
  });
  // ⚠️ Fal's own URL is EPHEMERAL. If our copy failed we still record what we have, but the
  // job is marked done either way — re-collecting would not produce a better url and the
  // charge has already been earned.
  const url = persisted?.url || withText.url || rawUrl;
  await mark({ status: JOB_STATUS.DONE, asset_url: url });
  return { status: "done", url, textBurned: !!withText.textBurned };
}

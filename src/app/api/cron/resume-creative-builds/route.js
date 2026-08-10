/**
 * Creative build sweeper.
 *
 * The browser drives generation while someone is watching the plan (see
 * useCohortDraft). This is the answer to "nobody is watching": the user said
 * build my ads and closed the laptop, or their tab died mid-build. Without this,
 * their draft would sit in `generating` until they happened to open the page
 * again — which is better than the old behavior (stuck forever) but still not
 * the promise Blot made.
 *
 * Same shape as sync-audience-matching, and for the same reason: an owner-driven
 * fast path plus a cron that covers the closed-tab case.
 *
 * It runs the SAME runGeneration every other trigger runs, so there is exactly
 * one implementation of "build this cohort" and the lease keeps the cron from
 * ever fighting a browser that is already driving. Drafts touched recently are
 * skipped outright — a live build heartbeats constantly, so recency is a cheap
 * proxy for "someone already has this".
 *
 * Cost control: this spends real money (image generation), so it is deliberately
 * bounded. At most MAX_DRAFTS_PER_RUN builds per invocation, oldest first, and a
 * wall-clock budget that leaves room to finish the run it started. A backlog
 * drains over successive runs instead of blowing the function limit.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { recordCronRun } from "@/services/cron/heartbeat";
import { isAuthorizedCron } from "@/lib/utils/cronAuth";
import { runGeneration } from "@/lib/ai/agents/blot/creativePhase/generation/runGeneration";
import { isLeaseStale } from "@/lib/ai/agents/blot/creativePhase/generation/generationLease";
import { getPhaseState, PHASE_STATUSES } from "@/lib/ai/agents/blot/creativePhase/phaseState";

export const runtime = "nodejs";
export const maxDuration = 300;

// Each build can take minutes. Two per run keeps the worst case inside the
// function budget while still draining a backlog across the 10-minute cadence.
const MAX_DRAFTS_PER_RUN = 2;
// Stop STARTING new builds past this point, so the one in flight can finish
// inside the 300s ceiling instead of being killed halfway.
const TIME_BUDGET_MS = 3 * 60 * 1000;
// A draft written to this recently is either actively building or being driven
// by a browser right now. Leave it alone.
const RECENTLY_TOUCHED_MS = 5 * 60 * 1000;

export async function GET(request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startedAt = Date.now();
  const supabase = createAdminClient();
  const errors = [];
  let processed = 0;

  try {
    // Narrow in SQL to drafts claiming to be generating; the lease/recency
    // checks need the parsed phase_state and happen below.
    const { data: rows, error } = await supabase
      .from("creative_cohort_drafts")
      .select("plan_id, user_id, locked_state, updated_at")
      .eq("locked_state->phase_state->>status", PHASE_STATUSES.GENERATING)
      .order("updated_at", { ascending: true })
      .limit(50);
    if (error) throw new Error(error.message);

    const now = Date.now();
    const stranded = (rows || []).filter((r) => {
      if (now - new Date(r.updated_at).getTime() < RECENTLY_TOUCHED_MS) return false;
      return isLeaseStale(getPhaseState(r.locked_state).generation_lease, now);
    });

    for (const row of stranded.slice(0, MAX_DRAFTS_PER_RUN)) {
      if (Date.now() - startedAt > TIME_BUDGET_MS) break;
      try {
        const result = await runGeneration({
          supabase,
          userId: row.user_id,
          planId: row.plan_id,
        });
        processed++;
        console.info("[cron:resume-creative-builds] ran", {
          plan_id: row.plan_id, status: result.status, filled: result.filled ?? null,
        });
      } catch (err) {
        errors.push(`${row.plan_id}: ${err?.message || "unknown"}`);
      }
    }

    await recordCronRun({
      name: "resume-creative-builds",
      startedAt,
      processed,
      idle: processed === 0,
      errors,
      details: { candidates: (rows || []).length, stranded: stranded.length },
    });
    return NextResponse.json({ ok: true, processed, stranded: stranded.length });
  } catch (err) {
    await recordCronRun({
      name: "resume-creative-builds",
      startedAt,
      ok: false,
      errors: [err?.message || "unknown"],
    });
    return NextResponse.json({ error: err?.message || "cron_failed" }, { status: 500 });
  }
}

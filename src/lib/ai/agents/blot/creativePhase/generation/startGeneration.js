/**
 * startGeneration — kick off runBatch for an approved creative plan.
 *
 * Shared seam between two callers:
 *   1. confirm_creative_plan tool — when the user verbally approves the
 *      proposal in chat, generation starts immediately (no intermediate
 *      ApprovalCard step). This is the primary path.
 *   2. /api/plans/:id/creative-plan/approve — legacy endpoint kept around
 *      for direct triggering (e.g. resume after a crash). Both routes flow
 *      through this helper so the state transition stays consistent.
 *
 * Side effects:
 *   - Reads phase_state and refuses if proposed_plan is missing.
 *   - Patches phase_state: status → generating, approved_plan_hash stamped,
 *     generation_progress initialized.
 *   - Fires runBatch in the background (Promise.resolve().then) so the
 *     caller can return quickly. Errors are logged, never thrown.
 *
 * Caller supplies a pre-built brandKit + product to avoid re-fetching when
 * the surrounding context already has them. Pass null and we'll load them.
 */

import { randomUUID } from "node:crypto";
import { buildBrandKit } from "@/lib/brand/buildBrandKit";
import { verifyPlan, readPhaseStateOnly, patchPhaseState } from "../tools/sharedHelpers";
import { PHASE_STATUSES, hashPlanData } from "../phaseState";
import { runBatch } from "./runBatch";

export async function startGeneration({
  supabase,
  userId,
  planId,
  batchId = null,
  brandKit = null,
  product = null,
}) {
  const auth = await verifyPlan(supabase, userId, planId);
  if (!auth.ok) {
    console.warn("[startGeneration] plan_not_found", { plan_id: planId, error: auth.error });
    return { ok: false, error: auth.error };
  }

  const { phase } = await readPhaseStateOnly(supabase, userId, planId);
  if (!phase.proposed_plan) {
    console.warn("[startGeneration] no_proposed_plan — confirm_creative_plan never ran", {
      plan_id: planId,
    });
    return { ok: false, error: "no_proposed_plan" };
  }

  const finalBatchId = batchId || randomUUID();
  const approvedPlanHash = hashPlanData(auth.plan.plan_data);
  const total = phase.proposed_plan.ad_count || 0;

  await patchPhaseState(supabase, userId, planId, {
    status: PHASE_STATUSES.GENERATING,
    approved_plan_hash: approvedPlanHash,
    generation_progress: {
      batch_id: finalBatchId,
      total,
      completed: 0,
      current_angle: null,
      started_at: new Date().toISOString(),
    },
  });
  console.log("[startGeneration] phase_state → generating, kicking off runBatch", {
    plan_id: planId, batch_id: finalBatchId, total, approved_plan_hash: approvedPlanHash,
  });

  const resolvedBrandKit = brandKit || (await buildBrandKit(supabase, userId));
  const resolvedProduct = product || auth.plan?.plan_data?.product || null;

  // Fire-and-forget so the chat turn returns quickly. runBatch persists
  // generation_progress on phase_state as it runs and the UI polls it via
  // useCohortDraft's SWR revalidation.
  Promise.resolve().then(() =>
    runBatch({
      supabase, userId, planId, batchId: finalBatchId,
      brandKit: resolvedBrandKit, plan: auth.plan, product: resolvedProduct, emitSSE: null,
    }).catch((err) => console.error("[startGeneration] runBatch failed", err)),
  );

  return { ok: true, batch_id: finalBatchId, total };
}

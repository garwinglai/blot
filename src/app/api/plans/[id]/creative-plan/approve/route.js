/**
 * POST /api/plans/:id/creative-plan/approve
 *
 * Called when the user clicks Approve on CreativePlanApprovalCard. Locks in
 * the proposed_plan, stamps approved_plan_hash for drift detection, flips
 * phase_state.status to "generating", and kicks off runBatch server-side.
 *
 * Idempotent: caller may pass batch_id to resume an interrupted batch.
 * Without batch_id, a fresh one is generated.
 *
 * Body: { batch_id? }
 * Returns: { ok, batch_id, total }
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { startGeneration } from "@/lib/ai/agents/blot/creativePhase/generation/startGeneration";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { id: planId } = await params;
    const body = await request.json().catch(() => ({}));
    const batchId = body?.batch_id || null;

    console.log("[creativePhase:approve] entry", { user_id: user.id, plan_id: planId, batch_id: batchId });

    const result = await startGeneration({
      supabase,
      userId: user.id,
      planId,
      batchId,
    });
    if (!result.ok) {
      const status = result.error === "plan_not_found" ? 404 : 400;
      return NextResponse.json({ error: result.error }, { status });
    }
    return NextResponse.json(result);
  } catch (err) {
    console.error("[creative-plan/approve]", err);
    return NextResponse.json(
      { error: err?.message || "creative_plan_approve_failed" },
      { status: 500 },
    );
  }
}

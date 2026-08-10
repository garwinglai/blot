/**
 * POST /api/cohort-drafts/:planId/cancel-generation
 *
 * Stops an in-flight creative batch. Backs the Stop button on the floating
 * "Generating creatives…" card.
 *
 * Cancel is COOPERATIVE, not a kill. The build runs detached from any request
 * (see buildCampaign's background promise), so there is no socket to close and
 * no AbortSignal that reaches it. We write a stop flag onto phase_state instead;
 * buildCohortCreatives reads it between boxes and skips everything it hasn't
 * started. An image already in flight still lands and is still charged — the
 * ads it saves are kept, not thrown away.
 *
 * It doubles as the unstick for a stranded build: a batch whose instance was
 * reclaimed leaves the draft on `generating` forever with editing locked, and
 * this is what puts it back into a state the owner can act on.
 *
 * Returns to ready_for_edit when at least one ad landed (there's work to edit),
 * otherwise back to discussing so Blot picks the conversation up where it was.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { deriveStatus } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { loadDraft, patchPhaseState } from "@/lib/ai/agents/blot/creativePhase/tools/sharedHelpers";
import { getPhaseState, PHASE_STATUSES } from "@/lib/ai/agents/blot/creativePhase/phaseState";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(_request, { params }) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { planId } = await params;
  if (!planId || !UUID_PATTERN.test(planId)) {
    return NextResponse.json({ error: "Invalid plan id" }, { status: 400 });
  }

  const { data: plan } = await supabase
    .from("campaign_plans")
    .select("id")
    .eq("id", planId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!plan) return NextResponse.json({ error: "Plan not found" }, { status: 404 });

  const { creatives, locked_state } = await loadDraft(supabase, user.id, planId);
  const phase = getPhaseState(locked_state);

  // Not building — nothing to stop. Idempotent so a double click, or a click
  // that races the batch finishing, is a no-op rather than an error toast.
  if (phase.status !== PHASE_STATUSES.GENERATING) {
    return NextResponse.json({ ok: true, canceled: false, already_settled: true });
  }

  const built = (creatives || []).filter((c) => deriveStatus(c) === "complete").length;
  const nextStatus = built > 0 ? PHASE_STATUSES.READY_FOR_EDIT : PHASE_STATUSES.DISCUSSING;

  await patchPhaseState(supabase, user.id, planId, {
    canceled_at: new Date().toISOString(),
    status: nextStatus,
  });

  return NextResponse.json({ ok: true, canceled: true, built, status: nextStatus });
}

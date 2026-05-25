/**
 * POST /api/blot/creative-phase/start
 *
 * Called by CampaignDetailContent.handleApprove after a successful plan
 * approve. Replaces the prior `blot:auto-send` CustomEvent dispatch.
 *
 * Inserts a directive user message (with asset reconciliation pre-computed)
 * and initializes phase_state. Frontend then triggers a chat stream over
 * that new message via the existing chat panel. No SSE here — clean
 * separation between "set up phase state" and "stream Blot's response".
 *
 * Body: { plan_id }
 * Returns: { ok, directive, reconciliation }
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { runCreativePhaseStartTrigger } from "@/lib/ai/agents/blot/syntheticTriggers/creativePhaseStart";

export const runtime = "nodejs";

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401, headers: { "Content-Type": "application/json" },
      });
    }

    const body = await request.json();
    const planId = body?.plan_id;
    if (!planId) {
      return new Response(JSON.stringify({ error: "plan_id required" }), {
        status: 400, headers: { "Content-Type": "application/json" },
      });
    }

    console.log("[creativePhase:start] entry", { user_id: user.id, plan_id: planId });

    const result = await runCreativePhaseStartTrigger({
      supabase,
      userId: user.id,
      planId,
    });
    if (!result.ok) {
      console.warn("[creativePhase:start] failed", { plan_id: planId, error: result.error });
      return new Response(JSON.stringify({ error: result.error }), {
        status: 400, headers: { "Content-Type": "application/json" },
      });
    }

    console.log("[creativePhase:start] ok", {
      plan_id: planId,
      reconciliation: result.reconciliation,
      directive_preview: (result.directive || "").slice(0, 120) + "…",
    });
    return new Response(JSON.stringify(result), {
      status: 200, headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err?.message || "creative_phase_start_failed" }), {
      status: 500, headers: { "Content-Type": "application/json" },
    });
  }
}

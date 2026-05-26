/**
 * generate_creative_batch — tool wrapper.
 *
 * Returns immediately with { ok, batch_id, total } so Blot's prose can say
 * "Generating 6 ads…" while the server-side loop runs async. The actual
 * generation happens in runBatch (per-angle, per-ad), which streams
 * creative_generated SSE events as each ad completes.
 *
 * This tool is typically NOT called by the LLM directly during chat — the
 * CreativePlanApprovalCard's accept endpoint calls runBatch server-side
 * after writing the approved phase_state. The tool is exposed for the case
 * where Blot needs to resume a stalled generation or kick off after some
 * manual intervention.
 */

import { tool } from "ai";
import { z } from "zod";
import { verifyPlan, readPhaseStateOnly, resolvePlanId } from "./sharedHelpers";
import { patchPhaseState } from "./sharedHelpers";
import { PHASE_STATUSES } from "../phaseState";
import { runBatch } from "../generation/runBatch";
import { buildBrandKit } from "@/lib/brand/buildBrandKit";

export function createGenerateCreativeBatchTool(ctx) {
  const { supabase, userId, emitSSE } = ctx;
  return tool({
    description:
      "Kick off (or resume) the per-ad generation loop after the user has approved the " +
      "creative plan structure. Returns immediately; ads stream into the form as each " +
      "completes. Idempotent on batch_id — calling with the same id resumes from the last " +
      "completed ad. Most flows trigger this from the approval-card API, not from chat.",
    inputSchema: z.object({
      batch_id: z.string().min(8).describe("Idempotency key. Re-using a batch_id resumes."),
    }),
    execute: async ({ batch_id }) => {
      const resolved = resolvePlanId(ctx);
      if (resolved.error) return resolved.error;
      const planId = resolved.planId;
      try {
        const auth = await verifyPlan(supabase, userId, planId);
        if (!auth.ok) return JSON.stringify({ error: auth.error });

        const { phase } = await readPhaseStateOnly(supabase, userId, planId);
        if (!phase.proposed_plan) {
          console.warn("[creativePhase:tool] generate_creative_batch no_proposed_plan", { plan_id: planId });
          return JSON.stringify({ error: "no_proposed_plan", hint: "Call confirm_creative_plan first" });
        }
        const total = phase.proposed_plan.ad_count || 0;
        console.log("[creativePhase:tool] generate_creative_batch kicking off", {
          plan_id: planId, batch_id, total, resuming: phase.generation_progress?.batch_id === batch_id,
        });

        await patchPhaseState(supabase, userId, planId, {
          status: PHASE_STATUSES.GENERATING,
          generation_progress: {
            batch_id,
            total,
            completed: phase.generation_progress?.batch_id === batch_id ? phase.generation_progress.completed : 0,
            current_angle: null,
            started_at: new Date().toISOString(),
          },
        });

        const brandKit = await buildBrandKit(supabase, userId);
        const product = auth.plan?.plan_data?.product || null;
        Promise.resolve().then(() =>
          runBatch({
            supabase, userId, planId, batchId: batch_id,
            brandKit, plan: auth.plan, product, emitSSE,
          }).catch((err) =>
            console.error("[creativePhase/runBatch] unhandled", { plan_id: planId, err: err.message }),
          ),
        );

        return JSON.stringify({ ok: true, batch_id, total, status: "started" });
      } catch (err) {
        return JSON.stringify({ error: err?.message || "generate_failed" });
      }
    },
  });
}

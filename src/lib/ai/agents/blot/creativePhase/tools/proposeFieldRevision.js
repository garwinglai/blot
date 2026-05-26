/**
 * propose_field_revision — per-field HITL.
 *
 * When the user is in the form editing ad 2 and chat-asks "make this hook
 * punchier", Blot drafts an alternative and emits a small approval card
 * showing current vs proposed inline. User clicks Apply to swap the field
 * via PATCH /api/cohort-drafts/[planId]/rows/[adIndex]. Mini PlanEdit-
 * style chrome.
 *
 * Different from regenerate_single_ad in scope: that redoes the whole ad,
 * this proposes a single field swap with the user's explicit consent gate.
 *
 * ad_index is optional — when omitted, falls back to ctx.activeAdIndex
 * (the ad the user is currently focused on in the staged view), then
 * phase_state.last_active_ad_index as a final fallback. Refuses if no
 * focus can be resolved.
 */

import { tool } from "ai";
import { z } from "zod";
import { verifyPlan, readPhaseStateOnly, resolvePlanId } from "./sharedHelpers";

export function createProposeFieldRevisionTool(ctx) {
  const { supabase, userId, activeAdIndex } = ctx;
  return tool({
    description:
      "Propose a revision to a SINGLE field on a single ad (hook, headline, primary_text, " +
      "cta, or description). Emits a small approval card showing current vs proposed so the " +
      "user can apply or reject. Use for surgical edits — 'make this hook punchier', " +
      "'shorten the headline'. ad_index is optional — if the user is focused on an ad in " +
      "the form, omit it and the server resolves to the focused ad. For broader changes, " +
      "use regenerate_single_ad.",
    inputSchema: z.object({
      ad_index: z.number().int().min(0).optional(),
      field: z.enum(["hook", "headline", "primary_text", "cta", "description"]),
      current_value: z.string(),
      proposed_value: z.string().min(1),
      rationale: z.string().min(5).describe("Why the proposed version is better"),
    }),
    execute: async (input) => {
      const resolved = resolvePlanId(ctx);
      if (resolved.error) return resolved.error;
      const planId = resolved.planId;
      try {
        const auth = await verifyPlan(supabase, userId, planId);
        if (!auth.ok) return JSON.stringify({ error: auth.error });

        const resolvedIndex = await resolveAdIndex({
          explicit: input.ad_index,
          ctxActive: activeAdIndex,
          supabase, userId, planId,
        });
        if (resolvedIndex == null) {
          console.warn("[creativePhase:tool] propose_field_revision no_focused_ad", { plan_id: planId });
          return JSON.stringify({
            error: "no_focused_ad",
            hint: "ad_index was omitted and no ad is focused. Ask the user which ad they mean, or have them click an ad in the editor.",
          });
        }

        console.log("[creativePhase:tool] propose_field_revision", {
          plan_id: planId, ad_index: resolvedIndex, field: input.field,
          resolved_from: input.ad_index != null ? "input" : (activeAdIndex != null ? "ctx" : "phase_state"),
        });
        return JSON.stringify({
          ok: true,
          pending_action: {
            action: "propose_field_revision",
            payload: {
              plan_id: planId,
              ad_index: resolvedIndex,
              field: input.field,
              current_value: input.current_value,
              proposed_value: input.proposed_value,
              rationale: input.rationale,
            },
          },
        });
      } catch (err) {
        return JSON.stringify({ error: err?.message || "propose_field_revision_failed" });
      }
    },
  });
}

async function resolveAdIndex({ explicit, ctxActive, supabase, userId, planId }) {
  if (typeof explicit === "number" && explicit >= 0) return explicit;
  if (typeof ctxActive === "number" && ctxActive >= 0) return ctxActive;
  try {
    const { phase } = await readPhaseStateOnly(supabase, userId, planId);
    if (typeof phase.last_active_ad_index === "number" && phase.last_active_ad_index >= 0) {
      return phase.last_active_ad_index;
    }
  } catch (_err) {
    // fall through to null
  }
  return null;
}

/**
 * regenerate_single_ad — regenerate ONE ad in place, preserving user-locked
 * fields and the rest of the cohort.
 *
 * Critical safety tool. Without this, a user saying "redo ad 3" would
 * tempt Blot to call generate_creative_batch, which would overwrite ads
 * 1, 2, 4, 5 too. This tool scopes the regeneration to a single ad_index.
 *
 * Defers actual generation to the same per-ad generator used by the
 * initial batch loop. Per-field locks (locked_state[ad_index].{angle, hook,
 * asset, cta, copy}) are honored — the generator only writes unlocked fields.
 *
 * ad_index is optional — when omitted, falls back to ctx.activeAdIndex
 * (the ad the user is currently focused on in the staged view), then
 * phase_state.last_active_ad_index. Refuses if no focus can be resolved.
 */

import { tool } from "ai";
import { z } from "zod";
import { verifyPlan, loadDraft, readPhaseStateOnly, resolvePlanId } from "./sharedHelpers";
import { regenerateAd } from "../generation/regenerateAd";

export function createRegenerateSingleAdTool(ctx) {
  const { supabase, userId, emitSSE, activeAdIndex } = ctx;
  return tool({
    description:
      "Regenerate the copy for a SINGLE ad while preserving the rest of the cohort and " +
      "any user-locked fields on that ad. Use when the user says 'redo ad 3' or 'make ad 2 " +
      "punchier'. ad_index is optional — if the user is focused on an ad in the form, omit " +
      "it and the server resolves to the focused ad. Never call generate_creative_batch to " +
      "redo one ad — that would overwrite every other ad's copy.",
    inputSchema: z.object({
      ad_index: z.number().int().min(0).optional(),
      reason: z.string().min(5)
        .describe("What to change about this ad — 'more specific', 'different framing', 'shorter hook'"),
      preserve_locked: z.boolean().default(true),
    }),
    execute: async ({ ad_index, reason, preserve_locked }) => {
      const resolved = resolvePlanId(ctx);
      if (resolved.error) return resolved.error;
      const planId = resolved.planId;
      try {
        const auth = await verifyPlan(supabase, userId, planId);
        if (!auth.ok) return JSON.stringify({ error: auth.error });

        const resolvedIndex = await resolveAdIndex({
          explicit: ad_index,
          ctxActive: activeAdIndex,
          supabase, userId, planId,
        });
        if (resolvedIndex == null) {
          console.warn("[creativePhase:tool] regenerate_single_ad no_focused_ad", { plan_id: planId });
          return JSON.stringify({
            error: "no_focused_ad",
            hint: "ad_index was omitted and no ad is focused. Ask the user which ad they mean, or have them click an ad in the editor.",
          });
        }
        console.log("[creativePhase:tool] regenerate_single_ad", {
          plan_id: planId, ad_index: resolvedIndex, reason: reason?.slice(0, 80), preserve_locked,
          resolved_from: ad_index != null ? "input" : (activeAdIndex != null ? "ctx" : "phase_state"),
        });

        const { creatives, locked_state } = await loadDraft(supabase, userId, planId);
        const target = creatives.find((c) => c.ad_index === resolvedIndex);
        if (!target) {
          return JSON.stringify({
            error: "ad_index_not_found",
            ad_index: resolvedIndex,
            available: creatives.map((c) => c.ad_index),
          });
        }

        const result = await regenerateAd({
          supabase, userId,
          plan: auth.plan, creative: target,
          locked: preserve_locked ? (locked_state?.[String(resolvedIndex)] || {}) : {},
          reason,
          emitSSE,
        });

        return JSON.stringify({
          ok: true,
          ad_index: resolvedIndex,
          regenerated_fields: result.updated_fields,
        });
      } catch (err) {
        return JSON.stringify({ error: err?.message || "regenerate_failed" });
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

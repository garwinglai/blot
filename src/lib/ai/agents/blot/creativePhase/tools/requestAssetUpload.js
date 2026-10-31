/**
 * show_card with action asset_upload — emit an upload-prompt card.
 *
 * Used when the user has too few assets (or wrong aspect ratios) for the
 * agreed ad count and Blot decides surfacing an upload affordance beats
 * trying to talk them through a workaround.
 *
 * Card opens ProductImagePicker inline. No DB writes — assets land via the
 * existing upload pipeline and SWR revalidates the asset count.
 */

import { tool } from "ai";
import { z } from "zod";
import { verifyPlan, resolvePlanId } from "./sharedHelpers";

export function createRequestAssetUploadTool(ctx) {
  const { supabase, userId } = ctx;
  return tool({
    description:
      "Emit an asset-upload prompt card when the user needs to add more images. Use when " +
      "the current asset count is insufficient for the proposed ad count, or when assets " +
      "don't cover the aspect ratios the proposed placements need. Explain why in 'reason' " +
      "so the card has user-facing context.",
    inputSchema: z.object({
      needed_count: z.number().int().min(1).max(20),
      aspect_ratios: z.array(z.enum(["1:1", "4:5", "9:16", "16:9"])).optional(),
      reason: z.string().min(5),
    }),
    execute: async (input) => {
      const resolved = resolvePlanId(ctx);
      if (resolved.error) return resolved.error;
      const planId = resolved.planId;
      try {
        const auth = await verifyPlan(supabase, userId, planId);
        if (!auth.ok) return JSON.stringify({ error: auth.error });

        console.log("[creativePhase:tool] show_card with action asset_upload", {
          plan_id: planId, needed_count: input.needed_count, aspect_ratios: input.aspect_ratios,
        });
        return JSON.stringify({
          ok: true,
          pending_action: {
            action: "request_asset_upload",
            payload: { plan_id: planId, ...input },
          },
        });
      } catch (err) {
        return JSON.stringify({ error: err?.message || "request_asset_upload_failed" });
      }
    },
  });
}

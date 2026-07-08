/**
 * Pixel selection persistence.
 * Shared by the select-pixel route (user picks in the Review modal) and the
 * launch-checks route (auto-select when the account has exactly one pixel).
 */

import { computePixelStatus, sharePixelToBlot } from "./pixel";
import { pinPlanPixel } from "@/lib/ads/plan/planAccessors";

/**
 * Select a specific pixel and attempt to share it to Blot.
 */
export async function selectAndShare(accessToken, pixel) {
  const status = computePixelStatus(pixel.last_fired_time);
  const shareResult = await sharePixelToBlot(accessToken, pixel.id);

  return {
    pixelStatus: status,
    pixelId: pixel.id,
    pixelName: pixel.name,
    pixelShared: shareResult.success,
  };
}

/**
 * Persist a pixel selection end to end: share to Blot's BM (best-effort),
 * write the selection onto the owning integration row, and pin it into the
 * plan (when planId is given) so the approved plan carries the exact pixel
 * it launches on — push verifies that pin, it never re-picks.
 *
 * @param {Object} args
 * @param {Object} args.supabase - authed client
 * @param {Object} args.integration - user_integrations row owning the pixel
 * @param {Object} args.pixel - { id, name, last_fired_time }
 * @param {string} args.userId
 * @param {string|null} [args.planId] - campaign_plans row to pin onto
 * @returns {Promise<{pixelStatus, pixelId, pixelName, pixelShared}>}
 */
export async function savePixelSelection({ supabase, integration, pixel, userId, planId = null }) {
  const result = await selectAndShare(integration.access_token, pixel);

  const { available_pixels, needs_pixel_selection, ...restMetadata } = integration.metadata || {};
  const { error } = await supabase
    .from("user_integrations")
    .update({
      metadata: {
        ...restMetadata,
        pixel_id: result.pixelId,
        pixel_name: result.pixelName,
        pixel_status: result.pixelStatus,
        pixel_shared: result.pixelShared,
      },
    })
    .eq("id", integration.id);
  if (error) throw new Error("Failed to save pixel selection");

  if (planId) {
    await pinPixelToPlan({ supabase, planId, userId, pixelId: pixel.id });
  }
  return result;
}

/**
 * Pin a pixel into a plan's plan_data. Ownership-scoped; no-op when the
 * plan row is missing.
 */
export async function pinPixelToPlan({ supabase, planId, userId, pixelId }) {
  const { data: plan } = await supabase
    .from("campaign_plans")
    .select("id, plan_data")
    .eq("id", planId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!plan?.plan_data) return;

  await supabase
    .from("campaign_plans")
    .update({ plan_data: pinPlanPixel(plan.plan_data, pixelId) })
    .eq("id", planId)
    .eq("user_id", userId);
}

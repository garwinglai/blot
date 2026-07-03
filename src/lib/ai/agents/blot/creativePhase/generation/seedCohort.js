/**
 * seedCreativesFromAngles — build the empty cohort boxes for an approved
 * angle set. One box per ad (angle.ad_count_in_angle ads per angle), each
 * tagged with the full angle steering so per-ad generation and the curate
 * gear read the angle off the row.
 *
 * Single source of truth for seeding, shared by:
 *   - confirm_creative_plan (seeds boxes, flips to `building`, curate gear fills)
 *   - runBatch.ensureSeed   (the generate-all / legacy batch path)
 *
 * Pure — no IO. Returns a fresh array; callers persist it.
 */

import { makeBlankCreative } from "@/lib/ads/cohortDraft/cohortDraftShape";

export function seedCreativesFromAngles({ angles, planLandingUrl = null, visionByAssetId = {} }) {
  const seeded = [];
  let idx = 0;
  for (const angle of angles || []) {
    const perAngle = Number.isInteger(angle?.ad_count_in_angle) ? angle.ad_count_in_angle : 0;
    const assignedIds = Array.isArray(angle?.provided_image_asset_ids)
      ? angle.provided_image_asset_ids
      : [];
    for (let i = 0; i < perAngle; i++) {
      const blank = makeBlankCreative({
        ad_index: idx,
        ad_set_role: "cold",
        landing_url: planLandingUrl,
      });
      // Carry the full strategy steering onto the row. Per-ad generation +
      // the curate gear read the angle off THIS row — dropping these fields
      // silently strips a generation of its buyer_reason / strategy guidance.
      blank.angle = {
        label: angle.label,
        framework: angle.framework,
        awareness_level: angle.awareness_level,
        angle_strategy: angle.angle_strategy,
        headline_strategy: angle.headline_strategy,
        body_framework: angle.body_framework,
        buyer_reason: angle.buyer_reason,
        // The approved hook line — the concrete opener the user signed off on.
        // The brief pass anchors each ad's hook on it; copy leads with it instead
        // of re-inventing a generic one.
        hook: angle.hook || null,
      };
      // Bind the user's shared image earmarked for this ad (i-th image assigned
      // to this angle), if any. ad_ready comes from the vision catalog so
      // BUILDING knows to use it as-is vs generate from it.
      const assignedAssetId = assignedIds[i];
      if (assignedAssetId) {
        blank.provided_image = {
          asset_id: assignedAssetId,
          ad_ready: visionByAssetId[assignedAssetId]?.ad_ready === true,
        };
      }
      seeded.push(blank);
      idx++;
    }
  }
  return seeded;
}

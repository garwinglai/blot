/**
 * Main orchestrator: creative experiment → rendered ad images.
 * Pipeline: resolve images → prepare (bg removal) → variation matrix → render → quality gates → persist.
 */

import { buildBrandKit } from "@/lib/brand";
import { getBudgetTier } from "@/lib/ads/business/tiers";
import { ANGLE_TYPES } from "@/lib/ads/angleTypes";
import { saveImageToAssets } from "@/services/assets/saveImageToAssets";
import { resolveImages } from "./resolveImages";
import { prepareImages } from "./prepareImages";
import { buildVariationMatrix } from "./variationMatrix";
import { deriveBrandColors, deriveTypography } from "./templateRegistry";
import { renderAd } from "./renderAd";
import { runQualityGates } from "./qualityGates";
import { meterFor } from "@/lib/billing/credits";

export async function renderCreativeBatch({ supabase, userId, experimentId, brandKit }) {
  const { data: experiment } = await supabase
    .from("creative_experiments")
    .select("*")
    .eq("id", experimentId)
    .eq("user_id", userId)
    .single();

  if (!experiment) return { ads: [], warnings: ["Experiment not found"], totalRendered: 0, totalPassed: 0 };

  const kit = brandKit || await buildBrandKit(supabase, userId);
  const brandColors = deriveBrandColors(kit);
  const typography = deriveTypography(kit);
  const { productImages, logo } = resolveImages(kit);

  // Prepare images (bg removal with caching)
  const enrichedImages = productImages.map(img => ({
    ...img,
    backgroundRemoved: img.background_removed,
    transparentUrl: img.transparent_url,
  }));
  const imageMap = await prepareImages({
    images: enrichedImages,
    supabase,
    meter: meterFor({ userId, supabase }, "image"),
  });
  const preparedImages = productImages.map(img => ({ id: img.id, url: imageMap.get(img.id) || img.url }));

  // Build variation matrix
  const budgetTier = getBudgetTier(experiment.budget_total_cents || 0);
  const angleConfig = ANGLE_TYPES[experiment.angle_id] || {};
  const variations = buildVariationMatrix({
    experiment, productImages: preparedImages, logo, budgetTier, brandColors, typography,
  });

  if (!variations.length) return { ads: [], warnings: ["No variations generated"], totalRendered: 0, totalPassed: 0 };

  // Render each variation
  const ads = [];
  const warnings = [];

  for (const spec of variations) {
    try {
      const fullSpec = { ...spec, angleConfig };
      let buffer = await renderAd(fullSpec);

      // Quality gates (with adaptive contrast re-render)
      let gates = await runQualityGates(buffer, fullSpec);
      if (gates.corrections.length > 0) {
        const corrected = { ...fullSpec };
        for (const c of gates.corrections) {
          if (c.type === "textColor") corrected.brandColors = { ...corrected.brandColors, text: c.value };
        }
        buffer = await renderAd(corrected);
        gates = await runQualityGates(buffer, corrected);
      }

      if (!gates.pass) { warnings.push(...gates.warnings); continue; }

      // Persist to storage + DB
      const { success, data } = await saveImageToAssets({
        buffer, contentType: "image/png",
        fileName: `ad_${spec.templateKey}_${spec.aspectRatio.replace(":", "x")}`,
        userId, supabase, category: "general",
        description: `${spec.hookText?.slice(0, 60)} — ${spec.headline?.slice(0, 40)}`,
      });

      if (!success) { warnings.push(`Upload failed for ${spec.templateKey}`); continue; }

      const copyData = { hookText: spec.hookText, headline: spec.headline, ctaText: spec.ctaText };
      const { data: adRow } = await supabase.from("generated_ads").insert({
        user_id: userId, image_url: data.url, storage_path: data.storage_path,
        status: "generated", experiment_id: experimentId, angle: experiment.angle_id,
        template_id: spec.templateKey, copy_data: copyData, quality_scores: gates.scores,
        image_width: spec.dimensions.width, image_height: spec.dimensions.height,
      }).select("id").single();

      ads.push({ id: adRow?.id, imageUrl: data.url, templateKey: spec.templateKey, angle: experiment.angle_id, hookText: spec.hookText });
      warnings.push(...gates.warnings);
    } catch (err) {
      console.error(`[renderCreativeBatch] Failed ${spec.templateKey}:`, err.message);
      warnings.push(`Render failed: ${spec.templateKey} — ${err.message}`);
    }
  }

  return { ads, warnings, totalRendered: variations.length, totalPassed: ads.length };
}

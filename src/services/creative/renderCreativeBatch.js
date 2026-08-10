/**
 * Main orchestrator: creative experiment → rendered ad images.
 * Pipeline: resolve images → prepare (bg removal) → variation matrix → render → quality gates → persist.
 */

import { buildBrandKit } from "@/lib/brand";
import { getBudgetTier } from "@/lib/ads/business/tiers";
import { ANGLE_TYPES } from "@/lib/ads/angleTypes";
import { resolveImages } from "./resolveImages";
import { prepareImages } from "./prepareImages";
import { buildVariationMatrix } from "./variationMatrix";
import { deriveBrandColors, deriveTypography } from "./templateRegistry";
import { renderAdFromSpec } from "./renderAdFromSpec";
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
      const rendered = await renderAdFromSpec({
        spec: fullSpec,
        supabase,
        userId,
        description: `${spec.hookText?.slice(0, 60)} — ${spec.headline?.slice(0, 40)}`,
      });

      warnings.push(...rendered.warnings);
      if (!rendered.ok) continue;

      const copyData = { hookText: spec.hookText, headline: spec.headline, ctaText: spec.ctaText };
      const { data: adRow } = await supabase.from("generated_ads").insert({
        user_id: userId, image_url: rendered.url, storage_path: rendered.storagePath,
        status: "generated", experiment_id: experimentId, angle: experiment.angle_id,
        template_id: spec.templateKey, copy_data: copyData, quality_scores: rendered.scores,
        image_width: spec.dimensions.width, image_height: spec.dimensions.height,
      }).select("id").single();

      ads.push({ id: adRow?.id, imageUrl: rendered.url, templateKey: spec.templateKey, angle: experiment.angle_id, hookText: spec.hookText });
    } catch (err) {
      console.error(`[renderCreativeBatch] Failed ${spec.templateKey}:`, err.message);
      warnings.push(`Render failed: ${spec.templateKey} — ${err.message}`);
    }
  }

  return { ads, warnings, totalRendered: variations.length, totalPassed: ads.length };
}

/**
 * Quick Pipeline
 *
 * Faster ad generation for chat tools (~15-20s single, ~25-30s batch).
 * Skips 4 LLM quality checks + color grading but adds fast programmatic gate.
 * Uses the same core steps as the full pipeline.
 *
 * Two entry points:
 *   runQuickPipeline  — Single ad (for variations, edits)
 *   runCreativeTestBatch — Multi-angle batch (for creative testing)
 */

import { analyzeRequest } from "./steps/analyze";
import { generateCreativeDirection } from "./steps/creativeDirection";
import { designLayout } from "./steps/layoutDesign";
import { generateCopy } from "./steps/copyGeneration";
import { handleHero } from "./steps/heroHandling";
import { generateBackground } from "./steps/backgroundGeneration";
import { generateElements } from "./steps/elementsGeneration";
import { compositeAdWithTextBehind, saveBaseComposite, saveComposite, fetchImageBuffer } from "./steps/composite";
import { compositeOverlayAd } from "./steps/overlayComposite";
import { generateTypographyDecisionsStep, renderTypographyStep, compositeTypography } from "./steps/typography";
import { runQualityGate } from "./qualityGate";
import { selectTemplate, selectTemplatesForBatch } from "./layouts/selectTemplate";
import { ANGLE_TYPES } from "./angles/angleTypes";
import { detectImageType } from "./utils/imageType";

// ── Canvas dimensions ────────────────────────────────────────────────

function getCanvasDimensions(format) {
  const dimensions = {
    square: { width: 1080, height: 1080, aspect: "1:1" },
    portrait: { width: 1080, height: 1350, aspect: "4:5" },
    landscape: { width: 1200, height: 628, aspect: "1.91:1" },
    story: { width: 1080, height: 1920, aspect: "9:16" },
  };
  return dimensions[format] || dimensions.square;
}

// ── Single ad (quick pipeline) ───────────────────────────────────────

/**
 * Generate a single ad quickly (~15-20s).
 *
 * @param {Object} params
 * @param {Object} params.brandKit - BrandKit object
 * @param {string} params.ad_goal - "awareness" | "conversion" | "promo"
 * @param {string} params.format - "square" | "portrait" | "landscape" | "story"
 * @param {string|null} params.product_focus - Product to feature
 * @param {string|null} params.promo_text - Promo text (e.g., "20% OFF")
 * @param {string|null} params.custom_instructions - User instructions
 * @param {string|null} params.creative_angle - Angle key (e.g., "benefit")
 * @param {string|null} params.templateKey - Explicit template to use
 * @param {Object|null} params.sharedAnalysis - Pre-computed analysis (for batches)
 * @param {Object|null} params.sharedHero - Pre-computed hero (for batches)
 * @param {Object} supabase - Supabase client
 * @param {string} userId - User ID
 * @returns {Promise<Object>} { id, status, image_url, context, duration_ms }
 */
export async function runQuickPipeline(params, supabase, userId) {
  const startTime = Date.now();
  const {
    brandKit,
    ad_goal = "awareness",
    format = "square",
    product_focus,
    promo_text,
    custom_instructions,
    creative_angle = null,
    templateKey = null,
    sharedAnalysis = null,
    sharedHero = null,
    sharedCompositeMode = null,
    sharedHeroBuffer = null,
  } = params;

  if (!brandKit) throw new Error("Brand kit is required");

  // Build original_prompt (TEXT NOT NULL)
  const angleName = creative_angle ? ANGLE_TYPES[creative_angle]?.name : null;
  const originalPrompt = custom_instructions
    || `${ad_goal} ad${angleName ? ` (${angleName})` : ""}${product_focus ? ` for ${product_focus}` : ""}`;

  // Create ad record
  const { data: adRecord, error: createError } = await supabase
    .from("generated_ads")
    .insert({
      user_id: userId,
      branding_id: brandKit.id,
      generation_version: 4,
      status: "generating",
      original_prompt: originalPrompt,
      platform: "instagram",
      format,
      metadata: {
        pipeline_type: "quick",
        creative_angle,
        template_key: templateKey,
      },
      pipeline_data: {
        started_at: new Date().toISOString(),
        params: { ad_goal, product_focus, promo_text, creative_angle },
      },
    })
    .select()
    .single();

  if (createError) {
    console.error("[QuickPipeline] Failed to create ad record:", createError.message);
    throw new Error("Failed to initialize ad generation");
  }

  const adId = adRecord.id;

  try {
    // Build context
    let context = {
      brandKit,
      product_focus,
      ad_goal,
      platform: "instagram",
      format,
      promo_text,
      custom_instructions,
      creative_angle,
      canvas: getCanvasDimensions(format),
      analysis: null,
      creativeDirection: null,
      layout: null,
      copy: null,
      hero: null,
      background: null,
      elements: null,
      composite: null,
      typography: null,
      qualityScores: {},
    };

    // Step 1: Analysis (use shared if available)
    if (sharedAnalysis) {
      context.analysis = sharedAnalysis;
    } else {
      const analysisResult = await analyzeRequest(context);
      context = { ...context, ...analysisResult };
    }

    // Step 2: Creative direction (angle-constrained)
    const cdResult = await generateCreativeDirection(context);
    context = { ...context, ...cdResult };

    // Step 3: Select template (if not provided)
    let selectedTemplate = null;
    if (templateKey) {
      const { LAYOUT_TEMPLATES } = await import("./layouts/templates");
      selectedTemplate = LAYOUT_TEMPLATES[templateKey];
    } else {
      const templateResult = selectTemplate({
        angle: creative_angle || "benefit",
        format,
        brandType: brandKit.business_type,
        hasProductImages: brandKit.has_product_images,
        conceptType: context.creativeDirection?.concept_type,
      });
      selectedTemplate = templateResult.template;
      context._templateKey = templateResult.templateKey;
    }

    // Step 4: Layout design (template-constrained)
    // Inject template regions into context for layoutDesign.js
    if (selectedTemplate) {
      context._templateConstraints = selectedTemplate;
    }
    const layoutResult = await designLayout(context);
    context = { ...context, ...layoutResult };

    // Step 5: Copy generation
    const copyResult = await generateCopy(context);
    context = { ...context, ...copyResult };

    // Step 6: Hero handling (use shared if available)
    if (sharedHero) {
      context.hero = sharedHero;
    } else {
      const heroResult = await handleHero(context);
      context = { ...context, ...heroResult };
    }

    // Step 6.5: Detect image type to choose compositing strategy
    const isProductHero = context.hero?.type === "product" && context.hero?.image_url;
    let compositeMode = params.sharedCompositeMode || "composite"; // default

    if (isProductHero && !params.sharedCompositeMode) {
      // Detect image type (transparent bg vs full-scene photo)
      const heroBuffer = await fetchImageBuffer(context.hero.image_url);
      if (heroBuffer) {
        compositeMode = await detectImageType(heroBuffer);
        context._heroBuffer = heroBuffer; // cache to avoid re-fetching
      }
    } else if (params.sharedCompositeMode) {
      // Use pre-detected mode from batch (avoid re-detecting per angle)
      // Also cache the hero buffer if provided
      if (isProductHero && !context._heroBuffer) {
        context._heroBuffer = params.sharedHeroBuffer || await fetchImageBuffer(context.hero.image_url);
      }
    }

    context._compositeMode = compositeMode;
    console.log(`[QuickPipeline] Composite mode: ${compositeMode}`);

    if (compositeMode === "full_scene") {
      // ── OVERLAY MODE ────────────────────────────────────────────────
      // Product photo IS the ad. Skip AI background + elements.
      // Resize product to fill canvas, add gradient + logo.

      // Step 9: Typography decisions (run BEFORE overlay composite)
      const typoDecResult = await generateTypographyDecisionsStep(context);
      context = { ...context, ...typoDecResult };

      // Step 10: Overlay composite
      const overlayResult = await compositeOverlayAd(context);
      context = { ...context, ...overlayResult };

      console.log("[QuickPipeline] Overlay mode — product as background, skipped AI bg + elements");
    } else {
      // ── COMPOSITE MODE ──────────────────────────────────────────────
      // Transparent product image. Generate clean background, place product on top.

      // Step 7+8: Background (skip elements for product-focused ads)
      if (isProductHero) {
        const bgResult = await generateBackground(context);
        context = { ...context, ...bgResult, elements: [] };
        console.log("[QuickPipeline] Skipping element generation — product-focused ad");
      } else {
        const [bgResult, elemResult] = await Promise.all([
          generateBackground(context),
          generateElements(context),
        ]);
        context = { ...context, ...bgResult, ...elemResult };
      }

      // Step 9: Typography decisions
      const typoDecResult = await generateTypographyDecisionsStep(context);
      context = { ...context, ...typoDecResult };

      // Step 10: Composite with text-behind
      const compResult = await compositeAdWithTextBehind(context);
      context = { ...context, ...compResult };
    }

    // Save base composite (pre-typography) for fast text edits
    let baseCompositeUrl = null;
    if (context.composite?.buffer) {
      baseCompositeUrl = await saveBaseComposite(context.composite.buffer, supabase, userId, adId);
    }

    // Step 11: Typography render
    const typoRenderResult = await renderTypographyStep(context);
    context = { ...context, ...typoRenderResult };

    // Step 12: Typography merge
    if (context.typography?.layers && context.composite?.buffer) {
      const mergeResult = await compositeTypography(
        context.composite.buffer,
        context.typography.layers,
        context
      );
      if (mergeResult?.buffer) {
        context.composite = { ...context.composite, buffer: mergeResult.buffer };
      }
    }

    // Step 13: Programmatic quality gate (replaces LLM quality checks)
    let qualityGateResult = { passed: true, score: 100, checks: [], warnings: [] };
    if (context.composite?.buffer) {
      qualityGateResult = await runQualityGate(context.composite.buffer, {
        canvas: context.canvas,
        layout: context.layout,
        colors: brandKit.colors,
      });

      context.qualityScores.quality_gate = qualityGateResult;

      if (!qualityGateResult.passed) {
        console.log(`[QuickPipeline] Quality gate failed (score: ${qualityGateResult.score}). Regenerating once...`);
        // TODO: Auto-regenerate on failure (Phase 2 enhancement)
        // For now, continue with warning
        context._qualityWarnings = qualityGateResult.warnings;
      }
    }

    // Save final composite
    let imageUrl = null;
    if (context.composite?.buffer) {
      imageUrl = await saveComposite(context.composite.buffer, supabase, userId, adId);
    }

    const totalDuration = Date.now() - startTime;

    // Update ad record
    await supabase
      .from("generated_ads")
      .update({
        status: "generated",
        image_url: imageUrl,
        image_width: context.canvas?.width,
        image_height: context.canvas?.height,
        pipeline_data: {
          ...adRecord.pipeline_data,
          completed_at: new Date().toISOString(),
          total_duration_ms: totalDuration,
          pipeline_type: "quick",
          canvas: context.canvas,
          layout: context.layout,
          typography_decisions: context.typographyDecisions,
          hero: context.hero ? { type: context.hero.type, image_url: context.hero.image_url } : null,
          background: context.background ? { url: context.background.url } : null,
          elements: context.elements,
          creative_direction: context.creativeDirection,
          analysis: context.analysis,
          base_composite_url: baseCompositeUrl,
          creative_angle,
          template_key: context._templateKey || templateKey,
          quality_gate: qualityGateResult,
        },
        quality_scores: context.qualityScores,
        copy_data: context.copy,
      })
      .eq("id", adId);

    console.log(`[QuickPipeline] Done: ${adId} in ${totalDuration}ms`);

    return {
      id: adId,
      status: "generated",
      image_url: imageUrl,
      duration_ms: totalDuration,
      context,
      creative_angle,
    };
  } catch (error) {
    await supabase
      .from("generated_ads")
      .update({
        status: "failed",
        pipeline_data: {
          ...adRecord.pipeline_data,
          failed_at: new Date().toISOString(),
          error: error.message,
        },
      })
      .eq("id", adId);

    throw error;
  }
}

// ── Batch (creative test) ────────────────────────────────────────────

/**
 * Generate a batch of ads, one per angle (~25-30s for 4 ads).
 * Shares analysis + hero across all angles, runs per-angle branches in parallel.
 *
 * @param {Object} params
 * @param {Object} params.brandKit - BrandKit object
 * @param {string} params.ad_goal - "awareness" | "conversion" | "promo"
 * @param {string} params.format - "square" | "portrait" | "landscape" | "story"
 * @param {string|null} params.product_focus - Product to feature
 * @param {string|null} params.promo_text - Promo text
 * @param {string[]} params.angles - Angle keys to generate
 * @param {Object} supabase - Supabase client
 * @param {string} userId - User ID
 * @returns {Promise<Object>} { batch_id, variations: [{ id, angle, image_url, ... }], duration_ms }
 */
export async function runCreativeTestBatch(params, supabase, userId) {
  const startTime = Date.now();
  const {
    brandKit,
    ad_goal = "awareness",
    format = "square",
    product_focus,
    promo_text,
    angles,
  } = params;

  if (!brandKit) throw new Error("Brand kit is required");
  if (!angles?.length) throw new Error("At least one angle is required");

  console.log(`[CreativeTestBatch] Starting ${angles.length} angles: ${angles.join(", ")}`);

  // ── Phase 1: Shared work (sequential) ────────────────────────────

  // Shared analysis
  const sharedContext = {
    brandKit,
    product_focus,
    ad_goal,
    platform: "instagram",
    format,
    promo_text,
    canvas: getCanvasDimensions(format),
  };

  const analysisResult = await analyzeRequest(sharedContext);
  const sharedAnalysis = analysisResult.analysis;

  // Shared hero — needs a minimal creativeDirection for hero_strategy.
  // Always default to "product" strategy — getProductImages() now matches
  // any non-logo image asset, so it will find images even if asset_category
  // isn't explicitly "product". Only fall back to typography-first if the
  // brand truly has zero image assets.
  const hasAnyImages = brandKit.assets?.some(
    (a) => !a.is_logo && a.asset_category !== "logo" && a.source_url
  );
  const heroContext = {
    ...sharedContext,
    analysis: sharedAnalysis,
    creativeDirection: {
      hero_strategy: hasAnyImages ? "product" : "typography-first",
    },
  };
  const heroResult = await handleHero(heroContext);
  const sharedHero = heroResult.hero;

  // Detect image type ONCE for the shared hero (avoid re-detecting per angle)
  let sharedCompositeMode = "composite";
  let sharedHeroBuffer = null;
  if (sharedHero?.type === "product" && sharedHero?.image_url) {
    sharedHeroBuffer = await fetchImageBuffer(sharedHero.image_url);
    if (sharedHeroBuffer) {
      sharedCompositeMode = await detectImageType(sharedHeroBuffer);
      console.log(`[CreativeTestBatch] Shared image type: ${sharedCompositeMode}`);
    }
  }

  // Select unique templates for each angle
  const templateMap = selectTemplatesForBatch(angles, format, {
    brandType: brandKit.business_type,
    hasProductImages: brandKit.has_product_images,
  });

  // ── Phase 2: Per-angle branches (parallel) ───────────────────────

  const batch_id = `batch_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const results = await Promise.allSettled(
    angles.map(async (angle) => {
      const templateInfo = templateMap.get(angle);
      try {
        const result = await runQuickPipeline(
          {
            brandKit,
            ad_goal,
            format,
            product_focus,
            promo_text,
            creative_angle: angle,
            templateKey: templateInfo?.templateKey || null,
            sharedAnalysis,
            sharedHero,
            sharedCompositeMode,
            sharedHeroBuffer,
          },
          supabase,
          userId
        );

        return {
          id: result.id,
          angle,
          angle_name: ANGLE_TYPES[angle]?.name || angle,
          image_url: result.image_url,
          template: templateInfo?.templateKey,
          duration_ms: result.duration_ms,
          status: "generated",
        };
      } catch (error) {
        console.error(`[CreativeTestBatch] Angle "${angle}" failed:`, error.message);
        return {
          angle,
          angle_name: ANGLE_TYPES[angle]?.name || angle,
          status: "failed",
          error: error.message,
        };
      }
    })
  );

  const variations = results.map((r) =>
    r.status === "fulfilled" ? r.value : r.reason || { status: "failed" }
  );

  const totalDuration = Date.now() - startTime;
  const successCount = variations.filter((v) => v.status === "generated").length;

  console.log(`[CreativeTestBatch] Done: ${successCount}/${angles.length} in ${totalDuration}ms`);

  return {
    batch_id,
    generation_type: "creative_test",
    angles,
    format,
    ad_goal,
    variations,
    success_count: successCount,
    total_count: angles.length,
    duration_ms: totalDuration,
  };
}

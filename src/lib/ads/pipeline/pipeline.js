/**
 * Ad Generation Pipeline
 *
 * Orchestrates the 16-step ad generation process:
 * 1. Analyze brand kit + request
 * 2. Creative direction (concept, vibe, approach)
 * 3. Layout design (custom, not template)
 * 4. Copy generation (fits layout)
 * 5. Hero handling (product image or AI-generated)
 * 6. Background generation (living textures)
 * 7. Elements generation (contextual floating elements)
 * 8. Quality checkpoint (pre-composite)
 * 9. Compositing (layered assembly with depth/blur)
 * 10. Quality checkpoint (post-composite)
 * 11. Typography rendering (12 techniques)
 * 12. Typography merge (composite text into image)
 * 13. Quality checkpoint (typography)
 * 14. Color grading (cohesion pass)
 * 15. Final quality review
 * 16. Output (final image + layer data)
 */

import { analyzeRequest } from "./steps/analyze";
import { generateCreativeDirection } from "./steps/creativeDirection";
import { designLayout } from "./steps/layoutDesign";
import { generateCopy } from "./steps/copyGeneration";
import { handleHero } from "./steps/heroHandling";
import { generateBackground } from "./steps/backgroundGeneration";
import { generateElements } from "./steps/elementsGeneration";
import { runQualityCheck, CHECKPOINTS, aggregateQualityScores } from "./steps/qualityCheck";
import { compositeAdWithTextBehind, saveBaseComposite, saveComposite } from "./steps/composite";
import { generateTypographyDecisionsStep, renderTypographyStep, compositeTypography } from "./steps/typography";
import { applyColorGradeStep } from "./steps/colorGrade";

/**
 * Convert buffer to base64 data URL for Vision API
 */
function bufferToDataUrl(buffer) {
  if (!buffer) return null;
  return `data:image/png;base64,${buffer.toString("base64")}`;
}

/**
 * Wrapper for quality check steps
 */
async function preCompositeCheck(context) {
  const imageUrls = [context.background?.url].filter(Boolean);
  const result = await runQualityCheck(CHECKPOINTS.PRE_COMPOSITE, context, imageUrls);
  return {
    qualityScores: {
      ...context.qualityScores,
      preComposite: result,
    },
  };
}

async function postCompositeCheck(context) {
  // Pass composite buffer as base64 data URL for Vision analysis
  const imageUrls = [];
  if (context.composite?.buffer) {
    const dataUrl = bufferToDataUrl(context.composite.buffer);
    if (dataUrl) imageUrls.push(dataUrl);
  }

  const result = await runQualityCheck(CHECKPOINTS.POST_COMPOSITE, context, imageUrls);
  return {
    qualityScores: {
      ...context.qualityScores,
      postComposite: result,
    },
  };
}

/**
 * Merge typography layers into the composite image
 * This is the CRITICAL step that adds text to the final ad
 */
async function mergeTypographyStep(context) {
  if (!context.typography?.layers?.all?.length) {
    console.log("[Pipeline] No typography layers to merge");
    return {};
  }

  if (!context.composite?.buffer) {
    console.warn("[Pipeline] No composite buffer to merge typography into");
    return { composite: context.composite }; // BUG-4 fix: Preserve existing composite instead of losing it
  }

  console.log(`[Pipeline] Merging ${context.typography.layers.all.length} typography layers...`);

  const updatedBuffer = await compositeTypography(
    context.composite.buffer,
    context.typography.layers,
    context
  );

  return {
    composite: {
      ...context.composite,
      buffer: updatedBuffer,
      hasTypography: true,
    },
  };
}

async function typographyCheck(context) {
  // Pass composite buffer with typography applied
  const imageUrls = [];
  if (context.composite?.buffer) {
    const dataUrl = bufferToDataUrl(context.composite.buffer);
    if (dataUrl) imageUrls.push(dataUrl);
  }

  const result = await runQualityCheck(CHECKPOINTS.TYPOGRAPHY, context, imageUrls);
  return {
    qualityScores: {
      ...context.qualityScores,
      typography: result,
    },
  };
}

async function finalQualityCheck(context) {
  // Pass final composite for final review
  const imageUrls = [];
  if (context.composite?.buffer) {
    const dataUrl = bufferToDataUrl(context.composite.buffer);
    if (dataUrl) imageUrls.push(dataUrl);
  }

  const result = await runQualityCheck(CHECKPOINTS.FINAL, context, imageUrls);
  return {
    qualityScores: {
      ...context.qualityScores,
      final: result,
      aggregated: aggregateQualityScores([
        context.qualityScores?.preComposite,
        context.qualityScores?.postComposite,
        context.qualityScores?.typography,
        result,
      ].filter(Boolean)),
    },
  };
}

/**
 * Capture the base composite buffer before typography merge overwrites it.
 * This snapshot enables fast text edits (~3-5s) — only in-front text is
 * re-rendered and composited onto this saved base image.
 */
async function captureBaseComposite(context) {
  if (!context.composite?.buffer) {
    console.warn("[Pipeline] No composite buffer to capture as base");
    return {};
  }

  // Copy the buffer so typography merge doesn't affect the saved reference
  const baseBuffer = Buffer.from(context.composite.buffer);
  console.log(`[Pipeline] Captured base composite (${baseBuffer.length} bytes)`);

  return {
    _baseCompositeBuffer: baseBuffer,
  };
}

/**
 * Pipeline step definitions with metadata
 *
 * failHard: If true, quality check failure will trigger retry
 * maxRetries: Maximum retry attempts for this step
 * qualityCheckpoint: Name of the quality score to check after this step
 * parallel: Array of step names that can run in parallel with this step
 *
 * ENH-1: Parallel Execution Support
 * Steps marked with parallelWith will execute concurrently for performance
 * Background + Elements generation are independent and can run together
 */
const PIPELINE_STEPS = [
  { name: "analyze", order: 1, fn: analyzeRequest },
  { name: "creative_direction", order: 2, fn: generateCreativeDirection },
  { name: "layout_design", order: 3, fn: designLayout },
  { name: "copy_generation", order: 4, fn: generateCopy },
  { name: "hero_handling", order: 5, fn: handleHero },
  // ENH-1: Background and Elements can run in parallel (marked with parallelGroup)
  { name: "background_generation", order: 6, fn: generateBackground, parallelGroup: "asset_generation" },
  { name: "elements_generation", order: 7, fn: generateElements, parallelGroup: "asset_generation" },
  { name: "typography_decisions", order: 8, fn: generateTypographyDecisionsStep }, // Generate decisions + behind-product layers BEFORE composite
  { name: "quality_check_pre", order: 9, fn: preCompositeCheck, failHard: true, qualityCheckpoint: "preComposite", maxRetries: 1 }, // ENABLED: Retry on pre-composite quality issues
  { name: "composite", order: 10, fn: compositeAdWithTextBehind }, // Accepts text-behind-product layers
  { name: "quality_check_post", order: 11, fn: postCompositeCheck, failHard: true, qualityCheckpoint: "postComposite", maxRetries: 1 },
  { name: "save_base_composite", order: 12, fn: captureBaseComposite }, // Snapshot composite buffer before typography overwrites it
  { name: "typography", order: 13, fn: renderTypographyStep }, // Renders remaining in-front text
  { name: "typography_merge", order: 14, fn: mergeTypographyStep }, // Merge in-front text into composite
  { name: "quality_check_typography", order: 15, fn: typographyCheck, failHard: true, qualityCheckpoint: "typography", maxRetries: 1 }, // ENABLED: Retry on typography quality issues
  { name: "color_grade", order: 16, fn: applyColorGradeStep },
  { name: "quality_check_final", order: 17, fn: finalQualityCheck, failHard: true, qualityCheckpoint: "final", maxRetries: 1 },
  // Step 18 (output/save) handled in runPipeline completion
];

/**
 * ENH-1: Run multiple steps in parallel
 * Groups steps by parallelGroup and runs them concurrently
 *
 * @param {Array} steps - Steps with same parallelGroup
 * @param {Object} context - Pipeline context
 * @param {Object} supabase - Supabase client
 * @param {string} adId - Ad ID for logging
 * @returns {Promise<Object>} Merged results from all parallel steps
 */
async function runParallelSteps(steps, context, supabase, adId) {
  console.log(`[Pipeline] Running ${steps.length} steps in parallel: ${steps.map(s => s.name).join(", ")}`);
  const startTime = Date.now();

  // Run all steps concurrently
  const results = await Promise.all(
    steps.map(step => runStep(step, context, supabase, adId))
  );

  // Merge all results
  const mergedResult = results.reduce((acc, result) => ({ ...acc, ...result }), {});

  const duration = Date.now() - startTime;
  console.log(`[Pipeline] Parallel steps completed in ${duration}ms (${Math.round(duration / steps.length)}ms avg per step)`);

  return mergedResult;
}

/**
 * Apply adjustments based on quality check issues
 * @param {Object} context - Current pipeline context
 * @param {Array} issues - List of issues from quality check
 * @returns {Object} Adjusted context
 */
function applyQualityAdjustments(context, issues) {
  const adjustments = { _qualityAdjustments: {} };

  for (const issue of issues) {
    const issueLower = (issue || "").toLowerCase();

    // Color/temperature issues
    if (issueLower.includes("color") || issueLower.includes("temperature") || issueLower.includes("mismatch")) {
      adjustments._qualityAdjustments.increaseColorMatching = true;
      console.log("[Pipeline] Adjustment: Increasing color matching intensity");
    }

    // Shadow issues
    if (issueLower.includes("shadow") || issueLower.includes("lighting")) {
      adjustments._qualityAdjustments.enhanceShadows = true;
      console.log("[Pipeline] Adjustment: Enhancing shadows");
    }

    // Text legibility issues
    if (issueLower.includes("legib") || issueLower.includes("text") || issueLower.includes("contrast")) {
      adjustments._qualityAdjustments.forceTextShadow = true;
      console.log("[Pipeline] Adjustment: Forcing text shadow for legibility");
    }

    // Cohesion issues
    if (issueLower.includes("cohesion") || issueLower.includes("disconnect") || issueLower.includes("separate")) {
      adjustments._qualityAdjustments.increaseCohesion = true;
      console.log("[Pipeline] Adjustment: Increasing cohesion");
    }
  }

  return { ...context, ...adjustments };
}

/**
 * Check if an error is a transient/retriable error (timeout, rate limit, etc.)
 * @param {Error} error - The error to check
 * @returns {boolean} True if the error is transient
 */
function isTransientError(error) {
  const message = (error.message || "").toLowerCase();

  // Timeout errors
  if (message.includes("timeout") || message.includes("timed out") || message.includes("econnreset")) {
    return true;
  }

  // Rate limiting
  if (message.includes("rate limit") || message.includes("429") || message.includes("too many requests")) {
    return true;
  }

  // Network errors
  if (message.includes("network") || message.includes("enotfound") || message.includes("econnrefused")) {
    return true;
  }

  // Service unavailable (temporary)
  if (message.includes("503") || message.includes("502") || message.includes("service unavailable")) {
    return true;
  }

  // Anthropic overload
  if (message.includes("overloaded") || message.includes("529")) {
    return true;
  }

  return false;
}

/**
 * Delay helper for retry backoff
 * @param {number} ms - Milliseconds to wait
 * @returns {Promise<void>}
 */
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Run a single pipeline step with timing, error handling, and automatic retry for transient errors
 * @param {Object} step - Step definition
 * @param {Object} context - Pipeline context
 * @param {Object} supabase - Supabase client for logging
 * @param {string} adId - Generated ad ID for logging
 * @param {number} attempt - Current attempt number (for retry logic)
 * @returns {Promise<Object>} Step result
 */
async function runStep(step, context, supabase, adId, attempt = 1) {
  const MAX_TRANSIENT_RETRIES = 2;
  const RETRY_DELAY_MS = 2000; // 2 seconds between retries

  const startTime = Date.now();
  console.log(`[Pipeline] Step ${step.order}: ${step.name} starting${attempt > 1 ? ` (attempt ${attempt})` : ""}...`);

  try {
    const result = await step.fn(context);
    const duration = Date.now() - startTime;

    console.log(`[Pipeline] Step ${step.order}: ${step.name} completed in ${duration}ms`);

    // Log step to database if we have an adId
    if (adId && supabase) {
      await supabase.from("ad_generation_steps").insert({
        ad_id: adId,
        step_name: step.name,
        step_order: step.order,
        input_data: { keys: Object.keys(context) },
        output_data: { keys: Object.keys(result || {}) },
        duration_ms: duration,
        status: "completed",
        completed_at: new Date().toISOString(),
        metadata: attempt > 1 ? { retry_attempts: attempt - 1 } : null,
      }).catch((err) => console.error(`[Pipeline] Failed to log step: ${err.message}`));
    }

    return result;
  } catch (error) {
    const duration = Date.now() - startTime;
    console.error(`[Pipeline] Step ${step.order}: ${step.name} failed after ${duration}ms:`, error.message);

    // Check if this is a transient error that should be retried
    if (isTransientError(error) && attempt <= MAX_TRANSIENT_RETRIES) {
      console.log(`[Pipeline] Transient error detected, retrying in ${RETRY_DELAY_MS}ms... (${attempt}/${MAX_TRANSIENT_RETRIES})`);

      // Log the retry attempt
      if (adId && supabase) {
        await supabase.from("ad_generation_steps").insert({
          ad_id: adId,
          step_name: `${step.name}_retry_${attempt}`,
          step_order: step.order,
          duration_ms: duration,
          status: "retrying",
          error_message: error.message,
          metadata: { attempt, reason: "transient_error" },
        }).catch((err) => console.warn(`[Pipeline] Step logging failed: ${err.message}`));
      }

      // Wait before retrying
      await delay(RETRY_DELAY_MS * attempt); // Exponential backoff

      // Retry the step
      return runStep(step, context, supabase, adId, attempt + 1);
    }

    // Log failure (non-retriable or max retries exceeded)
    if (adId && supabase) {
      await supabase.from("ad_generation_steps").insert({
        ad_id: adId,
        step_name: step.name,
        step_order: step.order,
        duration_ms: duration,
        status: "failed",
        error_message: error.message,
        metadata: attempt > 1 ? { final_attempt: attempt, exhausted_retries: true } : null,
      }).catch((err) => console.warn(`[Pipeline] Step logging failed: ${err.message}`));
    }

    throw error;
  }
}

/**
 * Run a step with quality check retry logic
 * @param {Object} step - Step definition
 * @param {Object} context - Pipeline context
 * @param {Object} supabase - Supabase client
 * @param {string} adId - Ad ID for logging
 * @param {number} retryCount - Current retry count
 * @returns {Promise<Object>} Updated context after step
 */
async function runStepWithRetry(step, context, supabase, adId, retryCount = 0) {
  const result = await runStep(step, context, supabase, adId);
  const updatedContext = { ...context, ...result };

  // Check if this step has a quality checkpoint to validate
  if (step.failHard && step.qualityCheckpoint) {
    const qualityResult = updatedContext.qualityScores?.[step.qualityCheckpoint];

    if (qualityResult && !qualityResult.pass) {
      const maxRetries = step.maxRetries || 1;

      if (retryCount < maxRetries) {
        console.log(`[Pipeline] Quality check failed for ${step.name}, retrying (${retryCount + 1}/${maxRetries})...`);

        // Apply adjustments based on issues
        const adjustedContext = applyQualityAdjustments(updatedContext, qualityResult.issues || []);

        // Retry the step
        return runStepWithRetry(step, adjustedContext, supabase, adId, retryCount + 1);
      }

      // Max retries exceeded - log warning but continue
      console.warn(`[Pipeline] Quality check failed after ${maxRetries} retries for ${step.name}. Continuing with best effort.`);

      // ENH-10: Track quality warnings for API response
      updatedContext._qualityWarnings = updatedContext._qualityWarnings || [];
      updatedContext._qualityWarnings.push({
        checkpoint: step.qualityCheckpoint,
        step: step.name,
        issues: qualityResult.issues || [],
        score: qualityResult.score,
      });

      // Log the quality failure but don't throw
      if (adId && supabase) {
        await supabase.from("ad_generation_steps").insert({
          ad_id: adId,
          step_name: `${step.name}_quality_failed`,
          step_order: step.order,
          status: "quality_warning",
          error_message: `Quality check failed: ${(qualityResult.issues || []).join(", ")}`,
        }).catch((err) => console.warn(`[Pipeline] Step logging failed: ${err.message}`));
      }
    }
  }

  return updatedContext;
}

/**
 * Execute the ad generation pipeline
 *
 * @param {Object} params - Generation parameters
 * @param {Object} params.brandKit - Complete brand kit data
 * @param {string} params.product_focus - Which product to feature (optional)
 * @param {string} params.ad_goal - "awareness" | "conversion" | "promo"
 * @param {string} params.platform - "instagram" | "facebook" | "google"
 * @param {string} params.format - "square" | "portrait" | "landscape"
 * @param {string} params.promo_text - Optional promo text like "20% OFF"
 * @param {string} params.custom_instructions - Any specific user requests
 * @param {Object} supabase - Supabase client
 * @param {string} userId - User ID
 * @returns {Promise<Object>} Generated ad data
 */
export async function runPipeline(params, supabase, userId) {
  const startTime = Date.now();
  console.log("[Pipeline] Starting ad generation pipeline");

  const {
    brandKit,
    product_focus,
    ad_goal = "awareness",
    platform = "instagram",
    format = "square",
    promo_text,
    custom_instructions,
  } = params;

  // Validate required inputs
  if (!brandKit) {
    throw new Error("Brand kit is required for ad generation");
  }

  // Create initial ad record
  // original_prompt is TEXT NOT NULL — must be set explicitly
  const originalPrompt = custom_instructions
    || `${ad_goal} ad${product_focus ? ` for ${product_focus}` : ""}`;

  const { data: adRecord, error: createError } = await supabase
    .from("generated_ads")
    .insert({
      user_id: userId,
      branding_id: brandKit.id,
      generation_version: 4,
      status: "generating",
      original_prompt: originalPrompt,
      platform,
      format,
      pipeline_data: {
        started_at: new Date().toISOString(),
        params: { ad_goal, product_focus, promo_text, custom_instructions },
      },
    })
    .select()
    .single();

  if (createError) {
    console.error("[Pipeline] Failed to create ad record:", createError.message);
    throw new Error("Failed to initialize ad generation");
  }

  const adId = adRecord.id;
  console.log(`[Pipeline] Created ad record: ${adId}`);

  // Build initial pipeline context
  let context = {
    // Input parameters
    brandKit,
    product_focus,
    ad_goal,
    platform,
    format,
    promo_text,
    custom_instructions,

    // Canvas dimensions based on format
    canvas: getCanvasDimensions(format),

    // Will be populated by steps
    analysis: null,
    creativeDirection: null,
    layout: null,
    copy: null,
    hero: null,
    background: null,
    elements: null,
    composite: null,
    typography: null,
    colorGrade: null,
    qualityScores: {},
  };

  try {
    // ENH-1: Run pipeline steps with parallel execution support
    let i = 0;
    while (i < PIPELINE_STEPS.length) {
      const step = PIPELINE_STEPS[i];

      // Check if this step is part of a parallel group
      if (step.parallelGroup) {
        // Collect all steps in the same parallel group
        const parallelSteps = [];
        let j = i;
        while (j < PIPELINE_STEPS.length && PIPELINE_STEPS[j].parallelGroup === step.parallelGroup) {
          parallelSteps.push(PIPELINE_STEPS[j]);
          j++;
        }

        // Run parallel steps together
        const parallelResult = await runParallelSteps(parallelSteps, context, supabase, adId);
        context = { ...context, ...parallelResult };

        // Skip to after the parallel group
        i = j;
        continue;
      }

      // Use retry-aware runner for steps with quality checks
      if (step.failHard) {
        context = await runStepWithRetry(step, context, supabase, adId);
      } else {
        const result = await runStep(step, context, supabase, adId);
        // Merge result into context
        context = { ...context, ...result };
      }

      i++;
    }

    // Pipeline complete - save final composite image
    const totalDuration = Date.now() - startTime;
    console.log(`[Pipeline] Complete in ${totalDuration}ms`);

    // Save base composite (pre-typography) to storage for fast text edits
    let baseCompositeUrl = null;
    if (context._baseCompositeBuffer) {
      baseCompositeUrl = await saveBaseComposite(context._baseCompositeBuffer, supabase, userId, adId);
    }

    // Save final composite to storage
    let imageUrl = null;
    if (context.composite?.buffer) {
      imageUrl = await saveComposite(context.composite.buffer, supabase, userId, adId);
      if (imageUrl) {
        console.log(`[Pipeline] Saved final image: ${imageUrl}`);
      } else {
        console.warn("[Pipeline] Failed to save final image to storage");
      }
    }

    // Update ad record with image URL and full pipeline context
    // Use 'generated' status — 'completed' is NOT in the CHECK constraint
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
          // Full context for edit tools and V1 migration
          canvas: context.canvas,
          layout: context.layout,
          typography_decisions: context.typographyDecisions,
          hero: context.hero ? { type: context.hero.type, image_url: context.hero.image_url } : null,
          background: context.background ? { url: context.background.url } : null,
          elements: context.elements,
          creative_direction: context.creativeDirection,
          analysis: context.analysis,
          base_composite_url: baseCompositeUrl,
        },
        quality_scores: context.qualityScores,
        copy_data: context.copy,
      })
      .eq("id", adId);

    return {
      id: adId,
      status: "generated",
      duration_ms: totalDuration,
      image_url: imageUrl,
      context,
    };
  } catch (error) {
    // Update ad record with failure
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

/**
 * Get canvas dimensions based on format
 * @param {string} format - "square" | "portrait" | "landscape"
 * @returns {Object} Canvas dimensions
 */
function getCanvasDimensions(format) {
  const dimensions = {
    square: { width: 1080, height: 1080, aspect: "1:1" },
    portrait: { width: 1080, height: 1350, aspect: "4:5" },
    landscape: { width: 1200, height: 628, aspect: "1.91:1" },
    story: { width: 1080, height: 1920, aspect: "9:16" },
  };

  return dimensions[format] || dimensions.square;
}

/**
 * Get pipeline step names for progress tracking
 * @returns {Array<string>} Step names
 */
export function getPipelineSteps() {
  return PIPELINE_STEPS.map((s) => s.name);
}

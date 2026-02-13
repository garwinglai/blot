/**
 * V3 Image Pipeline — Step Executor
 *
 * Runs an execution plan step-by-step, calling the correct fal.ai model
 * per step, chaining intermediate image URLs, and streaming progress.
 *
 * Design:
 *   - Sequential execution (each step may depend on the previous)
 *   - Intermediate results stored in a results map for $step_N_output tokens
 *   - One retry per step on transient failures
 *   - streamCallback fires thinking/progress events for the SSE stream
 */

import { getFalClient } from "@/services/fal/client";
import { uploadImageToFal } from "@/services/fal/generate";
import { CAPABILITY_MAP, MODEL_TO_CAPABILITY } from "./modelKnowledge";
import { buildStepInput } from "./promptBuilder";
import { retryWithBackoff } from "../utils/falTimeout";
import { upscaleSmallImage } from "../utils/upscaleSmallImage";

// ── Input token resolution ────────────────────────────────────────────

/**
 * Resolve $-tokens in an inputMap to actual URLs.
 *
 * @param {Object} inputMap — e.g. { image_url: "$user_image_0", prompt: null }
 * @param {Object} context — { imageUrls, brandKit, stepResults }
 * @returns {Object} Resolved inputs with actual URLs
 */
function resolveInputTokens(inputMap, { imageUrls, brandKit, stepResults }) {
  const resolved = {};

  for (const [key, value] of Object.entries(inputMap)) {
    if (value === null || value === undefined) continue;

    if (typeof value === "string" && value.startsWith("$")) {
      resolved[key] = resolveToken(value, { imageUrls, brandKit, stepResults });
    } else if (Array.isArray(value)) {
      resolved[key] = value.map((v) =>
        typeof v === "string" && v.startsWith("$")
          ? resolveToken(v, { imageUrls, brandKit, stepResults })
          : v
      );
    } else {
      resolved[key] = value;
    }
  }

  return resolved;
}

/**
 * Resolve a single $-token to a URL.
 */
function resolveToken(token, { imageUrls, brandKit, stepResults }) {
  // $user_image_N
  const userMatch = token.match(/^\$user_image_(\d+)$/);
  if (userMatch) {
    const idx = parseInt(userMatch[1], 10);
    if (!imageUrls?.[idx]) throw new Error(`No user image at index ${idx} for token ${token}`);
    return imageUrls[idx];
  }

  // $step_N_output
  const stepMatch = token.match(/^\$step_(\d+)_output$/);
  if (stepMatch) {
    const idx = parseInt(stepMatch[1], 10);
    if (!stepResults[idx]) throw new Error(`No result from step ${idx} for token ${token}`);
    return stepResults[idx];
  }

  // $brand_logo
  if (token === "$brand_logo") {
    if (!brandKit?.logo_url) throw new Error("Brand logo not available for token $brand_logo");
    return brandKit.logo_url;
  }

  // $brand_asset_N
  const assetMatch = token.match(/^\$brand_asset_(\d+)$/);
  if (assetMatch) {
    const idx = parseInt(assetMatch[1], 10);
    const productAssets = (brandKit?.assets || []).filter(
      (a) => a.asset_category === "product" && a.source_url
    );
    if (!productAssets[idx]) throw new Error(`No brand asset at index ${idx} for token ${token}`);
    return productAssets[idx].source_url;
  }

  throw new Error(`Unknown input token: ${token}`);
}

// ── Extract image URL from fal result ─────────────────────────────────

/**
 * Extract the output image URL from a fal.ai result.
 * Handles both single-image (bria) and multi-image (flux, ideogram, recraft) schemas.
 */
function extractImageUrl(result, capability) {
  const cap = CAPABILITY_MAP[capability];
  const data = result.data || result;

  if (cap?.outputKey === "image") {
    // Bria-style: { image: { url } }
    return data.image?.url || data.image;
  }

  if (cap?.outputKey === "images") {
    // Multi-image style: { images: [{ url }] }
    const images = data.images;
    if (images?.[0]?.url) return images[0].url;
    if (typeof images?.[0] === "string") return images[0];
  }

  // Fallback: dig for any URL
  if (data.image?.url) return data.image.url;
  if (data.images?.[0]?.url) return data.images?.[0]?.url;

  console.error("[StepExecutor] Could not extract image URL from result:", JSON.stringify(data).slice(0, 300));
  throw new Error(`Could not extract image URL from ${capability} result`);
}

// ── Ensure image is on fal storage ────────────────────────────────────

/**
 * Some fal models require images to be on fal.ai storage.
 * If the URL is already on fal.media, skip upload.
 */
async function ensureFalUrl(url) {
  if (!url) return url;
  if (url.includes("fal.media") || url.includes("fal.run")) return url;
  // Upload to fal storage
  console.log(`[StepExecutor] Uploading image to fal storage: ${url.slice(0, 80)}...`);
  return uploadImageToFal(url);
}

// ── Main executor ─────────────────────────────────────────────────────

/**
 * Execute a pipeline plan step by step.
 *
 * @param {Object} params
 * @param {Array} params.steps — Execution plan steps from the classifier
 * @param {string[]} params.imageUrls — User-provided image URLs
 * @param {Object|null} params.brandKit — Brand kit data
 * @param {string} params.aspectRatio — e.g. "square", "landscape"
 * @param {string} params.userQuery — Original user query
 * @param {Function} params.streamCallback — (event) => void — streams progress events
 * @returns {Promise<Object>} { finalImageUrl, intermediateResults, executionLog }
 */
export async function executeSteps({
  steps,
  imageUrls = [],
  brandKit = null,
  aspectRatio = "square",
  userQuery,
  streamCallback = () => {},
}) {
  const fal = getFalClient();
  const stepResults = {}; // idx → imageUrl
  const executionLog = [];
  const totalSteps = steps.length;

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    // Classifier sometimes returns model path (fal-ai/ideogram/v3) instead of capability ID
    const capabilityId = CAPABILITY_MAP[step.capability]
      ? step.capability
      : MODEL_TO_CAPABILITY[step.capability];
    const cap = CAPABILITY_MAP[capabilityId];

    if (!cap) {
      const err = `Unknown capability: ${step.capability}`;
      console.error(`[StepExecutor] ${err}`);
      executionLog.push({ step: i, capability: step.capability, error: err });
      continue;
    }

    // ── Stream progress ──
    streamCallback({
      type: "pipeline_step",
      stepIndex: i,
      totalSteps,
      label: step.description || cap.label,
      status: "active",
    });

    console.log(`[StepExecutor] Step ${i + 1}/${totalSteps}: ${step.capability} (${cap.model})`);

    try {
      // Resolve input tokens → actual URLs
      const resolvedInputs = resolveInputTokens(step.inputMap || {}, {
        imageUrls,
        brandKit,
        stepResults,
      });

      // Ensure images are on fal storage where needed
      if (resolvedInputs.image_url) {
        resolvedInputs.image_url = await ensureFalUrl(resolvedInputs.image_url);
      }
      if (resolvedInputs.image_urls) {
        resolvedInputs.image_urls = await Promise.all(
          resolvedInputs.image_urls.map(ensureFalUrl)
        );
        // Upscale any image < 256x256 (required by composite_images / qwen)
        if (capabilityId === "composite_images") {
          resolvedInputs.image_urls = await Promise.all(
            resolvedInputs.image_urls.map((url) =>
              upscaleSmallImage(url, streamCallback)
            )
          );
        }
      }
      if (resolvedInputs.mask_url) {
        resolvedInputs.mask_url = await ensureFalUrl(resolvedInputs.mask_url);
      }

      // Build the full fal input
      const falInput = buildStepInput({
        capability: capabilityId,
        promptOverride: step.promptOverride,
        userQuery,
        brandKit,
        aspectRatio,
        resolvedInputs,
      });

      console.log(`[StepExecutor] Calling ${cap.model} with keys: ${Object.keys(falInput).join(", ")}`);

      // Execute with retry
      const result = await retryWithBackoff(
        () => fal.subscribe(cap.model, { input: falInput, logs: true }),
        { maxRetries: 1, operationName: `Step ${i + 1}: ${step.capability}` }
      );

      // Extract output URL
      const outputUrl = extractImageUrl(result, capabilityId);
      stepResults[i] = outputUrl;

      executionLog.push({
        step: i,
        capability: step.capability,
        model: cap.model,
        outputUrl,
        durationMs: result.data?.timings?.inference ? Math.round(result.data.timings.inference * 1000) : null,
      });

      // Stream step completion
      streamCallback({
        type: "pipeline_step",
        stepIndex: i,
        totalSteps,
        label: step.description || cap.label,
        status: "done",
      });

      // Optionally stream intermediate image
      if (i < steps.length - 1) {
        streamCallback({
          type: "intermediate_image",
          url: outputUrl,
          stepLabel: step.description || cap.label,
        });
      }
    } catch (error) {
      // Log full error details for debugging fal API issues
      console.error(`[StepExecutor] Step ${i + 1} failed:`, error.message);
      if (error.status) console.error(`[StepExecutor] HTTP status: ${error.status}`);
      if (error.body) console.error(`[StepExecutor] Response body:`, JSON.stringify(error.body).slice(0, 500));

      executionLog.push({
        step: i,
        capability: step.capability,
        model: cap.model,
        error: error.message,
      });

      // Stream step failure
      streamCallback({
        type: "pipeline_step",
        stepIndex: i,
        totalSteps,
        label: step.description || cap.label,
        status: "error",
      });

      // If this step's output is needed by a later step, we can't continue
      const isNeeded = steps.slice(i + 1).some((s) =>
        JSON.stringify(s.inputMap || {}).includes(`$step_${i}_output`)
      );

      if (isNeeded) {
        console.error(`[StepExecutor] Step ${i + 1} output is required by a later step — aborting pipeline`);
        break;
      }
      // Otherwise, skip this step and try to continue
    }
  }

  // Find the final output — last successful step
  const lastSuccessIdx = Object.keys(stepResults)
    .map(Number)
    .sort((a, b) => b - a)[0];

  return {
    finalImageUrl: stepResults[lastSuccessIdx] || null,
    intermediateResults: { ...stepResults },
    executionLog,
  };
}

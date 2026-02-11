/**
 * V3 Image Pipeline — Main Entry Point
 *
 * Orchestrates: classify intent → execute steps → return result.
 *
 * Usage (from a chat tool):
 *
 *   const result = await runImagePipeline({
 *     userQuery: "Remove background and place my mug on a coffee shop table",
 *     imageUrls: ["https://...mug.png"],
 *     brandKit,
 *     aspectRatio: "landscape",
 *     streamCallback: (event) => { ... },
 *   });
 *
 *   // result.finalImageUrl  → URL of the last generated image
 *   // result.displayMarkdown → Markdown for the chat message
 *   // result.executionLog    → Array of step logs for debugging
 */

import { classifyIntent } from "./intentClassifier";
import { executeSteps } from "./stepExecutor";

/**
 * Run the full V3 image pipeline.
 *
 * @param {Object} params
 * @param {string} params.userQuery — The user's message / request
 * @param {string[]} [params.imageUrls] — URLs of user-uploaded images (already on fal or public)
 * @param {Object|null} [params.brandKit] — Structured brand kit data
 * @param {string} [params.aspectRatio] — "square" | "portrait_4x5" | "story" | "landscape"
 * @param {Function} [params.streamCallback] — (event) => void — streams thinking/progress events
 * @returns {Promise<Object>} { finalImageUrl, displayMarkdown, executionLog, plan }
 */
export async function runImagePipeline({
  userQuery,
  imageUrls = [],
  brandKit = null,
  aspectRatio = "square",
  streamCallback = () => {},
}) {
  const startTime = Date.now();

  // ── Step 1: Classify intent → execution plan ──
  streamCallback({ type: "thinking", step: "Analyzing your request..." });

  let plan;
  try {
    plan = await classifyIntent({ userQuery, imageUrls, brandKit });
  } catch (err) {
    console.error("[V3 Pipeline] Intent classification failed:", err.message);
    return {
      finalImageUrl: null,
      displayMarkdown: `Sorry, I couldn't understand the image request. ${err.message}`,
      executionLog: [{ phase: "classify", error: err.message }],
      plan: null,
    };
  }

  // No image steps needed
  if (!plan.steps.length) {
    return {
      finalImageUrl: null,
      displayMarkdown: null, // Let the regular chat handle it
      executionLog: [{ phase: "classify", result: "no_image_steps" }],
      plan,
    };
  }

  // ── Step 2: Execute the plan ──
  streamCallback({ type: "thinking", step: "Starting image generation..." });

  const { finalImageUrl, intermediateResults, executionLog } = await executeSteps({
    steps: plan.steps,
    imageUrls,
    brandKit,
    aspectRatio,
    userQuery,
    streamCallback,
  });

  const totalDuration = Date.now() - startTime;

  // ── Step 3: Build display output ──
  streamCallback({ type: "thinking", step: "Finishing up..." });

  let displayMarkdown;

  if (finalImageUrl) {
    const stepsDescription = plan.steps.map((s) => s.description).join(" → ");
    displayMarkdown = `![Generated image](${finalImageUrl})\n\n*${stepsDescription}* — completed in ${(totalDuration / 1000).toFixed(1)}s`;
  } else {
    const errors = executionLog.filter((l) => l.error);
    const errorSummary = errors.map((e) => `Step ${(e.step ?? 0) + 1}: ${e.error}`).join("; ");
    displayMarkdown = `Image generation failed. ${errorSummary || "Unknown error."}`;
  }

  console.log(`[V3 Pipeline] Done in ${totalDuration}ms — ${plan.steps.length} steps, final: ${finalImageUrl ? "success" : "failed"}`);

  return {
    finalImageUrl,
    displayMarkdown,
    executionLog,
    plan,
    intermediateResults,
    durationMs: totalDuration,
  };
}

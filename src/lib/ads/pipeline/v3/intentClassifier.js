/**
 * V3 Image Pipeline — Intent Classifier
 *
 * Uses the LLM to analyse the user query + available images + brandKit
 * and produce a structured JSON execution plan.
 *
 * Output schema:
 * {
 *   steps: [
 *     {
 *       capability: "remove_background",
 *       description: "Remove background from the product photo",
 *       inputMap: { image_url: "$user_image_0" },
 *       promptOverride: null
 *     },
 *     {
 *       capability: "scene_placement",
 *       description: "Place product on coffee shop table",
 *       inputMap: { image_url: "$step_0_output", prompt: null },
 *       promptOverride: "A professional hero shot of a white ceramic mug on a rustic coffee shop table next to a window, warm natural light"
 *     }
 *   ]
 * }
 *
 * Special input tokens:
 *   $user_image_N   → imageUrls[N] from the user
 *   $brand_logo     → brandKit.logo_url
 *   $brand_asset_N  → brandKit.assets[N].source_url
 *   $step_N_output  → output URL from step N (chaining)
 */

import { generateTextWithFallback } from "@/lib/ai/router";
import { getModelKnowledgePrompt } from "./modelKnowledge";

// ── System prompt for the classifier ──────────────────────────────────

function buildClassifierPrompt(brandKit) {
  const modelKnowledge = getModelKnowledgePrompt();

  const brandContext = brandKit
    ? [
        `Brand: ${brandKit.business_name || "Unknown"}`,
        brandKit.business_type ? `Type: ${brandKit.business_type}` : null,
        brandKit.colors?.length ? `Colors: ${brandKit.colors.map((c) => `${c.hex}${c.role ? ` (${c.role})` : ""}`).join(", ")}` : null,
        brandKit.brand_voice?.length ? `Voice: ${brandKit.brand_voice.join(", ")}` : null,
        brandKit.visual_style_tags?.length ? `Style: ${brandKit.visual_style_tags.join(", ")}` : null,
        brandKit.logo_url ? `Logo available as $brand_logo` : null,
        brandKit.has_product_images ? `Product images available in brand assets` : null,
      ].filter(Boolean).join("\n")
    : "No brand kit available.";

  return `You are an image pipeline planner for Blot, an AI ad-creative platform.

Given a user's request, available images, and brand context, produce an execution plan as a JSON array of steps.

${modelKnowledge}

## Brand Context
${brandContext}

## Rules

1. Output ONLY valid JSON — no markdown, no explanation, no code fences.
2. Each step must use exactly one capability ID from: remove_background, erase_object, add_text_typography, scene_placement, composite_images, logo_vector_art, in_context_edit, full_ad_design. Use the ID (e.g. full_ad_design), never the model path (e.g. fal-ai/ideogram/v3).
3. Order steps logically: e.g. remove_background BEFORE scene_placement.
4. Chain outputs: use "$step_N_output" to reference the result of step N (0-indexed).
5. Use "$user_image_N" for user-provided images (0-indexed).
6. Use "$brand_logo" for the brand's logo URL when needed.
7. If the user's request doesn't need images at all, return { "steps": [] }.
8. Keep promptOverride concise but specific — include lighting, angle, style details.
9. For text-on-image tasks, include ALL desired text in double-quotes within promptOverride.
10. For full_ad_design, use it when there are NO product images and the user wants a complete design.
11. Prefer fewer steps — don't add unnecessary steps.
12. Maximum 4 steps per plan.

## Output Schema

{
  "steps": [
    {
      "capability": "string — one of: remove_background, erase_object, add_text_typography, scene_placement, composite_images, logo_vector_art, in_context_edit, full_ad_design (never the model path)",
      "description": "string — human-readable step description for UI display",
      "inputMap": { "key": "value or $token" },
      "promptOverride": "string | null — custom prompt for this step, or null to auto-generate"
    }
  ]
}`;
}

// ── Build user message with context ───────────────────────────────────

function buildUserMessage(userQuery, imageUrls, brandKit) {
  const parts = [`User request: "${userQuery}"`];

  if (imageUrls?.length) {
    parts.push(`\nUser-provided images (${imageUrls.length}):`);
    imageUrls.forEach((url, i) => {
      parts.push(`  $user_image_${i}: ${url}`);
    });
  } else {
    parts.push("\nNo user-provided images.");
  }

  if (brandKit?.assets?.length) {
    const productAssets = brandKit.assets.filter(
      (a) => a.asset_category === "product" && a.source_url
    );
    if (productAssets.length) {
      parts.push(`\nBrand product images (${productAssets.length}):`);
      productAssets.forEach((a, i) => {
        parts.push(`  $brand_asset_${i}: ${a.source_url} (${a.file_name})`);
      });
    }
  }

  parts.push("\nProduce the execution plan JSON:");

  return parts.join("\n");
}

// ── Main classifier function ──────────────────────────────────────────

/**
 * Classify user intent and produce an execution plan.
 *
 * @param {Object} params
 * @param {string} params.userQuery — The user's message
 * @param {string[]} params.imageUrls — URLs of user-uploaded images
 * @param {Object|null} params.brandKit — Structured brand kit data
 * @returns {Promise<{ steps: Array }>} Execution plan
 */
export async function classifyIntent({ userQuery, imageUrls = [], brandKit = null }) {
  const systemPrompt = buildClassifierPrompt(brandKit);
  const userMessage = buildUserMessage(userQuery, imageUrls, brandKit);

  console.log("[V3 Classifier] Classifying intent...");

  const { text } = await generateTextWithFallback("fast", {
    system: systemPrompt,
    prompt: userMessage,
    maxTokens: 2000,
  });

  // Parse — strip any accidental code fences the LLM might add
  const cleaned = text
    .replace(/^```(?:json)?\s*/m, "")
    .replace(/\s*```\s*$/m, "")
    .trim();

  let plan;
  try {
    plan = JSON.parse(cleaned);
  } catch (err) {
    console.error("[V3 Classifier] Failed to parse plan JSON:", cleaned);
    throw new Error(`Intent classifier returned invalid JSON: ${err.message}`);
  }

  // Validate structure
  if (!plan.steps || !Array.isArray(plan.steps)) {
    throw new Error("Intent classifier plan missing 'steps' array");
  }

  // Cap at 4 steps
  if (plan.steps.length > 4) {
    console.warn(`[V3 Classifier] Plan has ${plan.steps.length} steps, capping at 4`);
    plan.steps = plan.steps.slice(0, 4);
  }

  console.log(`[V3 Classifier] Plan: ${plan.steps.length} step(s) → ${plan.steps.map((s) => s.capability).join(" → ")}`);

  return plan;
}

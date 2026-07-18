/**
 * planCohortVisualDirections — ONE LLM call that art-directs the WHOLE creative
 * set at once, so the ads spread across distinct visual territories instead of
 * each being designed blind to its siblings (the near-duplicate problem).
 *
 * Replaces N independent per-angle generateVisualConcept calls with one
 * coordinated pass: fewer LLM calls AND real, forced diversity (no two ads share
 * an environment / lighting / camera). Returns a map ad_index -> { scene,
 * technique }, or null on any failure — a null lets the caller fall back to the
 * per-box art director, so the set still builds (just without coordination).
 *
 * Kill switch: CREATIVE_COHORT_DIVERSITY_ENABLED="false" reverts to the per-box
 * path (default on).
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai";
import { buildCohortDirectionsPrompt } from "./buildCohortDirectionsPrompt";

const COHORT_DIRECTIONS_TIMEOUT_MS = 45000;
const MAX_PRODUCT_IMAGES = 3;

export function isCohortDiversityEnabled() {
  return process.env.CREATIVE_COHORT_DIVERSITY_ENABLED !== "false";
}

export const cohortDirectionsSchema = z.object({
  set_reasoning: z
    .string()
    .min(20)
    .describe(
      "How you're spreading the SET across distinct visual territories — the environment, lighting, and camera each ad claims so no two overlap.",
    ),
  directions: z
    .array(
      z.object({
        ad_index: z.number().int(),
        hook: z
          .string()
          .min(3)
          .max(160)
          .describe(
            "The one-line hook this ad's copy leads with — the first thing the viewer reads (~5-12 words). Lead with the angle's Approved hook when shown (a close variant is fine); DISTINCT from any other ad in the same angle. Grounded in the real buyer_reason + brand proof; no hype words, no invented stats.",
          ),
        technique: z.enum(["contrast", "problem_moment", "before_after", "payoff_in_use"]),
        scene: z
          .string()
          .min(20)
          .max(1200)
          .describe(
            "A short, plain scene for an image model that ARGUES this ad's angle in one glance — not a plain product-on-white shot. A NATIVE feed photo: clean, natural, even light and an everyday setting; NOT a movie still (no cinematic color grade, moody drama, or glow). Name only what's in frame — the setting, the props, how the product is used. Describe the world around the product (its appearance is locked). ONE short paragraph, 1-3 sentences. Keep on-image words in overlay_text, not here. No logos or watermarks.",
          ),
        overlay_text: z
          .string()
          .max(48)
          .optional()
          .describe(
            'OPTIONAL short line of text to render ON this ad\'s image if it makes a stronger ad (e.g. "50% OFF", "Never scrub again") — a few words, no sentences. Leave empty/omit when the picture argues on its own.',
          ),
      }),
    )
    .min(1),
});

/**
 * @param {Object} args
 * @param {Object} args.creativeCtx  - the shared brand/business context
 * @param {Array}  args.boxes        - open cohort boxes ([{ ad_index, angle }])
 * @param {Object} [args.product]    - { title, description, ... }
 * @param {string[]} [args.productImageUrls] - representative product photo(s) for vision
 * @returns {Promise<Object|null>} map ad_index -> { scene, hook, technique }, or null
 */
export async function planCohortVisualDirections({
  creativeCtx,
  boxes,
  product = null,
  productImageUrls = [],
}) {
  try {
    const ads = (Array.isArray(boxes) ? boxes : [])
      .filter((b) => Number.isInteger(b?.ad_index))
      .map((b) => ({ ad_index: b.ad_index, angle: b.angle || {} }));
    if (ads.length === 0) return null;

    const images = (Array.isArray(productImageUrls) ? productImageUrls : [])
      .filter(Boolean)
      .slice(0, MAX_PRODUCT_IMAGES);

    const prompt = buildCohortDirectionsPrompt({
      creativeCtx,
      ads,
      product,
      hasProductImage: images.length > 0,
    });

    // Multimodal when we have the product photo — same as the per-angle director,
    // so the scenes physically fit the real object.
    const content = [{ type: "text", text: prompt }];
    for (const url of images) content.push({ type: "image", image: url });

    const callPromise = generateObjectWithFallback("chat", {
      schema: cohortDirectionsSchema,
      messages: [{ role: "user", content }],
      temperature: 0.85, // variety, but the diversity mandate carries the spread
    });
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("cohort_directions_timeout")), COHORT_DIRECTIONS_TIMEOUT_MS),
    );
    const { object } = await Promise.race([callPromise, timeoutPromise]);

    const byIndex = {};
    for (const d of object?.directions || []) {
      const scene = typeof d?.scene === "string" ? d.scene.trim() : "";
      const hook = typeof d?.hook === "string" ? d.hook.trim() : "";
      const overlayText = typeof d?.overlay_text === "string" ? d.overlay_text.trim() : "";
      if (Number.isInteger(d?.ad_index) && scene) {
        byIndex[d.ad_index] = {
          scene,
          hook: hook || null,
          technique: d.technique || null,
          overlay_text: overlayText || null,
        };
      }
    }
    return Object.keys(byIndex).length ? byIndex : null;
  } catch (err) {
    console.warn("[planCohortVisualDirections] failed:", err?.message);
    return null;
  }
}

/**
 * generateVisualConcept — one LLM call that art-directs a per-angle SCENE for the
 * ad image. The image counterpart to generateSingleAd.
 *
 * Why this exists: image generation is image-to-image with the product locked, so
 * the SCENE around the product is the only lever for variation. Previously that
 * scene was a generic template keyed on the angle's short label, so distinct
 * angles produced near-identical images. This translates the angle's full
 * strategy into a concrete scene, grounded in the product + brand, so each ad
 * looks distinct and on-message.
 *
 * Runs in parallel with the copy call (see generateOneCreative). Returns
 * { scene, reasoning } or null — a null result lets the caller fall back to a
 * minimal scene rather than block image generation on a flaky text call.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai";
import { buildVisualConceptPrompt } from "./buildVisualConceptPrompt";

const VISUAL_CONCEPT_TIMEOUT_MS = 30000;

export const visualConceptSchema = z.object({
  visual_reasoning: z
    .string()
    .min(20)
    .describe(
      "FIRST: the angle's argument, which ONE ad technique best sells it (contrast vs the worse alternative, the problem moment, before/after, or payoff-in-use), and the concept you'll commit to. Then write the scene.",
    ),
  scene: z
    .string()
    .min(20)
    .max(1200)
    .describe(
      "A short, plain scene for an image model that ARGUES the angle in one glance (the product used in a real moment, staged against the worse alternative, or a before/after change) — not a plain product-on-white shot. A NATIVE feed photo: clean, natural, even light and an everyday setting; NOT a movie still (no cinematic color grade, moody drama, or glow). Name only what's in frame — the setting, the props, how the product is used. Describe the world around the product (its appearance is locked from the reference). ONE short paragraph, 1-3 sentences. Keep on-image words in overlay_text, not here. No logos or watermarks.",
    ),
  overlay_text: z
    .string()
    .max(48)
    .optional()
    .describe(
      'OPTIONAL short line of text to render ON the image if it makes a stronger ad (e.g. "50% OFF", "Never scrub again") — a few words, no sentences. Leave empty/omit when the picture argues on its own.',
    ),
});

// Cap on how many product photos to attach. The art director needs to SEE the
// object, not every angle of it — 3 is plenty of sight and bounds the token cost
// of the vision input (one small call, runs in parallel with the image).
const MAX_PRODUCT_IMAGES = 3;

export async function generateVisualConcept({
  creativeCtx,
  angle,
  product = null,
  userHint = null,
  styleNote = null,
  productImageUrls = [],
}) {
  try {
    const images = (Array.isArray(productImageUrls) ? productImageUrls : [])
      .filter(Boolean)
      .slice(0, MAX_PRODUCT_IMAGES);
    const prompt = buildVisualConceptPrompt({
      creativeCtx,
      angle,
      product,
      userHint,
      styleNote,
      hasProductImage: images.length > 0,
    });
    // Multimodal when we have the product photo — the art director designs the
    // scene from the REAL object, not just its name. Every model in the "chat"
    // chain is vision-capable, so the fallback can't choke on the image. Falls
    // back to a text-only prompt when no photo is available (behavior unchanged).
    const content = [{ type: "text", text: prompt }];
    for (const url of images) content.push({ type: "image", image: url });
    const callPromise = generateObjectWithFallback("chat", {
      schema: visualConceptSchema,
      messages: [{ role: "user", content }],
      temperature: 0.9, // visual variety — push for distinct scenes across angles
    });
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("visual_concept_timeout")), VISUAL_CONCEPT_TIMEOUT_MS),
    );
    const { object } = await Promise.race([callPromise, timeoutPromise]);
    const scene = typeof object?.scene === "string" ? object.scene.trim() : "";
    if (!scene) return null;
    const overlayText = typeof object?.overlay_text === "string" ? object.overlay_text.trim() : "";
    return { scene, reasoning: object.visual_reasoning || null, overlay_text: overlayText || null };
  } catch (err) {
    console.warn("[generateVisualConcept] failed:", err?.message, { angle: angle?.label });
    return null;
  }
}

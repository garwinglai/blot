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
      "A concrete, art-directed AD CONCEPT for an image model — it must ARGUE the angle visually (e.g. the product staged against the worse alternative, the problem it ends, or the payoff in real use), not just sit in a pretty setting with the benefit implied. Name the environment, lighting and mood, how the product is staged or used, camera framing, and the supporting elements that carry the argument. Describe only the world around the product (its appearance is locked from the reference). One vivid paragraph, 3-5 sentences (keep it under ~1000 characters). No text, headlines, logos, or watermarks.",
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
    return { scene, reasoning: object.visual_reasoning || null };
  } catch (err) {
    console.warn("[generateVisualConcept] failed:", err?.message, { angle: angle?.label });
    return null;
  }
}

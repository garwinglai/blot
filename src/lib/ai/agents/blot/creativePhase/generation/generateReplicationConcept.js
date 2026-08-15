/**
 * generateReplicationConcept — the vision-driven art director for the COPY path.
 *
 * The replicate flow's weakness was a generic template ("imitate the reference's
 * look") that no LLM ever grounded against the actual images. This gives Blot
 * EYES on BOTH the competitor/reference ad AND the user's real product, and lets
 * it reason out a concrete art direction: what specifically makes the reference
 * work (composition, framing, lighting, palette, mood, energy) and exactly how to
 * stage THIS product in that style to serve THIS angle.
 *
 * The output is the creative direction only. The mechanical rails — keep the
 * product identity-locked, imitate the reference's LOOK not its content/logos —
 * stay in buildReplicationInstruction (the caller wraps this scene with them).
 * So: LLM + vision do the creative work; the deterministic layer only guarantees
 * identity + IP safety.
 *
 * Mirrors generateVisualConcept: returns { scene, reasoning } or null (a null
 * lets the caller fall back rather than block image gen on a flaky text call).
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai";
import { logEvent } from "@/lib/utils/eventLog";
import { angleStrategyGuidance } from "./frameworks.js";

const REPLICATION_CONCEPT_TIMEOUT_MS = 30000;
const MAX_PRODUCT_IMAGES = 3;

export const replicationConceptSchema = z.object({
  visual_reasoning: z
    .string()
    .min(20)
    .describe(
      "FIRST: read the reference ad — its composition, framing, camera angle, lighting, color palette, mood, and energy — then say how you'll stage the user's product in that same style to serve the angle. Then write the scene.",
    ),
  // ⚠️ THE CAP HAS TO AGREE WITH WHAT THE PROMPT ASKS FOR. It was 600 characters —
  // about 90 words — while the prompt orders the model to NAME the composition,
  // framing, camera angle, lighting, palette, mood AND the staging. Those two
  // instructions contradict each other, so the model wrote the paragraph it was asked
  // for, the schema rejected it, all three models in the chain failed the same way,
  // and the call returned null. In the build that degraded silently to the bare rails;
  // in the picture beat it surfaced as "the scene draft hit a snag" on the one ad the
  // owner had hand-picked a reference for. Same family as the contradictory image
  // rules: when a limit and an instruction disagree, the output is the casualty.
  scene: z
    .string()
    .min(20)
    .max(1400)
    .describe(
      "A concrete art direction for an image model that RECREATES the reference ad's look with the user's product as the hero. Name the composition, framing, lighting, palette, mood, and exactly how the product is placed or used — translated to THIS product, not the reference's. Describe only how to stage the world; the product's appearance is locked from its own photo, and the reference's text, logos, and its own product are NOT reproduced. One vivid, shootable paragraph. No text, headlines, or logos in the image.",
    ),
});

/**
 * Pure prompt builder (testable without a model call). Grounds the art director
 * in the angle + product; the actual look comes from the attached reference ad,
 * which the model sees as an image.
 */
export function buildReplicationConceptPrompt({
  creativeCtx = {},
  angle = {},
  product = null,
  // Whether a real product photo is attached alongside the reference. FALSE is a
  // legitimate case, not an edge case: a SaaS or service business has nothing to
  // photograph and can still ask for a reference ad's look. This prompt used to
  // assert "the attached product is the hero" unconditionally, so on that path it
  // pointed the model at an image that was never sent — and a model told to keep a
  // product it cannot see invents one.
  hasProductPhoto = true,
} = {}) {
  const business = creativeCtx.business || {};
  const angleStrategy = angle.angle_strategy || null;

  return [
    "You are the art director for ONE Meta ad image. Produce a single JSON object matching the schema.",
    "",
    hasProductPhoto
      ? "The user shared a reference ad whose LOOK they want, and you must recreate that look featuring the user's OWN product. Two images are attached below: first the REFERENCE AD (the style to imitate), then the PRODUCT (the hero that must appear in the new ad). STUDY BOTH before you write."
      : "The user shared a reference ad whose LOOK they want, and you must recreate that look for THEIR business. ONE image is attached: the REFERENCE AD (the style to imitate). There is no product photograph and no physical product to depict. STUDY IT before you write.",
    "",
    "## What to take from the reference ad (and what not to)",
    "TAKE its style: composition, subject placement, camera angle and distance, lighting direction and quality, color palette, mood, and energy. NAME these specifics in your scene so the image model can hit them — don't just say 'imitate the look'.",
    "DO NOT take its content: never reproduce the reference's text, headlines, logos, brand marks, or the specific product/person IT shows. You're imitating the look, not cloning the ad.",
    // The line above says "don't copy its text" and the model obeyed it — then wrote
    // NEW text about the reference's business anyway, because that was the only
    // business described to it. Not copying the words is not the same as not
    // borrowing the subject, so both have to be said.
    "AND DO NOT take its SUBJECT MATTER. Paraphrasing what the reference sells is the same failure as copying its words: if the reference is a file-storage tool and this advertiser runs Meta ads, nothing in the frame is about files. Every idea in the picture comes from the Grounding section below. If you find yourself describing a category the Grounding does not mention, you are describing the wrong company.",
    "",
    ...(hasProductPhoto
      ? [
          "## What to do with the product",
          "The attached product is the hero of the new ad — keep it the unmistakable subject. Its real appearance is locked from its photo (the image model preserves it), so don't describe how it looks; describe how it's STAGED in the reference's style: where it sits, how it's lit, what surrounds it, how it's framed.",
          "Translate the reference's staging to THIS product honestly — if the reference hero is held in-hand and yours sits on a surface, adapt the idea so it fits the real object, don't force a mismatch.",
        ]
      : [
          "## What fills the hero area instead",
          "Whatever occupies the reference's hero position, replace it with the equivalent for THIS business, described concretely. If the reference shows a screen or interface, describe the panel, card, or conversation this business would show there, cropped close enough that its few words read on a phone. If it shows a person or a moment, describe the person or moment this business's buyer is actually in.",
          "Keep the reference's staging and let the subject change: same composition and same light, a hero that belongs to this advertiser.",
        ]),
    "",
    "## Serve the angle",
    `Angle: ${angle.label || "(unspecified)"}`,
    angle.buyer_reason ? `The buyer's real reason to act: ${angle.buyer_reason}` : null,
    angleStrategy ? `Motivation lever: ${angleStrategy} — ${angleStrategyGuidance(angleStrategy)}` : null,
    "Recreate the reference's look, but bend the staging so it also makes this angle's reason to buy land.",
    "",
    // ⚠️⚠️ THIS BLOCK USED TO BE INDUSTRY + AUDIENCE, AND THAT IS NOT A BUSINESS.
    //
    // "Technology & SaaS" plus "small business owners" describes ten thousand
    // companies. Asked to restage a reference for one of them, the model filled the
    // gap with the nearest concrete thing it had — the reference's own company.
    // Dogfooded 2026-08-14: a Meta ads tool got an ad reading "Seamless file
    // sharing, storage & collaboration". Nothing was disobeyed; there was simply
    // nothing here to be right about. The fix is the same one that worked for the
    // headline, the support line and the price on the exact path: supply the facts.
    "## Grounding — this is the business the ad is FOR",
    business.name ? `Business: ${business.name}` : null,
    business.description ? `What they do: ${String(business.description).slice(0, 400)}` : null,
    product?.title
      ? `Product: ${product.title}${product.description ? ` — ${String(product.description).slice(0, 300)}` : ""}`
      : null,
    business.industry ? `Industry: ${business.industry}` : null,
    business.target_audience ? `Audience: ${business.target_audience}` : null,
    Array.isArray(business.brand_colors) && business.brand_colors.length
      ? `Brand colours (the ONLY colours to draw with): ${business.brand_colors.join(", ")}`
      : null,
    business.brand_voice ? `Brand voice: ${String(business.brand_voice).slice(0, 200)}` : null,
    Array.isArray(business.value_props) && business.value_props.length
      ? `What they claim: ${business.value_props.join(" · ").slice(0, 300)}`
      : null,
    "",
    // The reference's palette belongs to whoever made it. Taking it makes an ad that
    // does not match the page it clicks through to, and the reader reads that
    // mismatch as being in the wrong place.
    ...(Array.isArray(business.brand_colors) && business.brand_colors.length
      ? [
          "## Colour",
          `Take the reference's COMPOSITION and contrast, not its colours. Everything you draw — `
          + `blocks, buttons, pills, callouts, arrows, interface chrome — uses ${business.brand_colors.join(", ")}. `
          + "Name the hex you are using in the scene. Real-world surfaces in the shot (a wall, a "
          + "desk, daylight, skin) are not bound by this; drawn elements are.",
          "",
        ]
      : []),
    "## Hard rules",
    hasProductPhoto
      ? "- Describe the staging/scene only — never the product's own design (its photo is the source of truth for how it looks)."
      : "- Describe what is actually in frame. With no product photo your words are the only thing the image model gets, so the hero has to be something real and specific to this business, not a stand-in object.",
    "- No text, headlines, captions, logos, or watermarks in the image — the words live in the ad copy, generated separately.",
    "- One vivid, shootable paragraph. Name what's actually in frame; don't stack empty adjectives ('premium, beautiful').",
    "",
    "Think first in visual_reasoning (read the reference, then plan the staging), then write the scene.",
  ]
    .filter(Boolean)
    .join("\n");
}

export async function generateReplicationConcept({
  creativeCtx,
  angle,
  product = null,
  productImageUrls = [],
  referenceAdUrl = null,
}) {
  if (!referenceAdUrl) return null;
  try {
    const productImages = (Array.isArray(productImageUrls) ? productImageUrls : [])
      .filter(Boolean)
      .slice(0, MAX_PRODUCT_IMAGES);
    // The prompt must agree with what is actually attached below. Asserting a
    // product hero with no product image sent is how a made-up product ends up in
    // the frame.
    const prompt = buildReplicationConceptPrompt({
      creativeCtx,
      angle,
      product,
      hasProductPhoto: productImages.length > 0,
    });

    // Vision input: the reference ad first (the look to imitate), then the
    // product (the hero). Every model in the "chat" chain is vision-capable.
    const content = [
      { type: "text", text: prompt },
      { type: "text", text: "REFERENCE AD — imitate this look only; do not copy its text, logos, or its product:" },
      { type: "image", image: referenceAdUrl },
    ];
    if (productImages.length > 0) {
      content.push({ type: "text", text: "PRODUCT — the hero that must appear in the new ad:" });
      for (const url of productImages) content.push({ type: "image", image: url });
    }

    const callPromise = generateObjectWithFallback("chat", {
      schema: replicationConceptSchema,
      messages: [{ role: "user", content }],
      temperature: 0.8,
    });
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("replication_concept_timeout")), REPLICATION_CONCEPT_TIMEOUT_MS),
    );
    const { object } = await Promise.race([callPromise, timeoutPromise]);
    const scene = typeof object?.scene === "string" ? object.scene.trim() : "";
    if (!scene) return null;
    return { scene, reasoning: object.visual_reasoning || null };
  } catch (err) {
    // ⚠️ A console.warn is invisible in production, and this call failing is not a
    // small thing: it is the difference between copying the ad the owner chose and
    // inventing something else. It failed for MONTHS behind a silent fallback because
    // nothing outside the dev terminal ever recorded a reason. Same rule as the Fal
    // failures — the user gets a plain message, the full reason goes to event_logs.
    console.warn("[generateReplicationConcept] failed:", err?.message, { angle: angle?.label });
    try {
      await logEvent({
        level: "warn",
        source: "creative-replication",
        eventType: "replication_concept.failed",
        message: `Couldn't read the reference ad: ${err?.message || "unknown error"}`,
        context: {
          angle_label: angle?.label || null,
          has_product_photo: (productImageUrls || []).filter(Boolean).length > 0,
          error_name: err?.name || null,
        },
      });
    } catch {}
    return null;
  }
}

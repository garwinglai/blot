/**
 * Build the prompt for the per-angle visual-concept generator — the IMAGE
 * counterpart to buildAdPrompt.
 *
 * The copy track translates an angle's strategy into words. Without a matching
 * step, the image track only ever saw the angle's short LABEL, so every angle
 * got the same generic product-on-white hero shot. This turns the SAME angle
 * into a concrete, art-directed SCENE so each ad looks distinct and on-message.
 *
 * Pure + side-effect free (mirrors buildAdPrompt) so it's unit-testable without a
 * model call. The product stays locked by the image model from the reference
 * photo — this describes the WORLD around it, never the product's own appearance.
 */

import { angleStrategyGuidance } from "./frameworks.js";
import { creativeObjectivePosture } from "./creativeObjectivePosture.js";
import { isLeanPromptEnabled } from "@/lib/ai/shared/leanPromptFlag";

export function buildVisualConceptPrompt({
  creativeCtx = {},
  angle = {},
  product = null,
  userHint = null,
  styleNote = null,
  hasProductImage = false,
}) {
  const business = creativeCtx.business || {};
  const brand = creativeCtx.brand || {};
  const posture = creativeObjectivePosture(creativeCtx.plan?.objective);
  const angleStrategy = angle.angle_strategy || null;
  const valueProps = Array.isArray(brand.value_props) ? brand.value_props.slice(0, 4) : [];
  const lean = isLeanPromptEnabled();

  // Anti-beauty-shot principle: stated once (lean) vs. thrice (full).
  const antiBeautyShot = lean
    ? "A scroll-stopping ad SHOWS the angle's argument — it makes the viewer FEEL the reason to buy. It does not place the product in a nice scene and lean on a caption. Litmus test: if the scene only makes sense once you add words on top, it has failed."
    : [
        "A scroll-stopping ad SHOWS the angle's argument — it does not place the product in a nice setting and lean on a caption to explain the benefit. The image itself must make a viewer FEEL the reason to buy.",
        "ANTI-PATTERN — do NOT do this: the product sitting in a clean, attractive scene with the benefit written across it as text. That is a beauty shot, not an ad. Litmus test: if your scene only makes sense once you add words on top, it has failed — redesign it so the picture carries the message alone.",
      ].join("\n");

  // Four techniques by name: one fully worked (lean) vs. one worked + full illustration (full).
  const techniquesBlock = lean
    ? [
        "Reach for the ONE ad technique that best argues this angle's buyer_reason:",
        "- CONTRAST: stage the product against the worse alternative it replaces — the messy, wasteful, costly, or frustrating old way — so the win reads instantly, side by side.",
        "- PROBLEM MOMENT: dramatize the exact pain the product ends, with the product present as the fix.",
        "- BEFORE / AFTER: show the change the product creates.",
        "- PAYOFF IN USE: the target person in their real world, visibly better off because of the product.",
        "Example of the IDEA only (a DIFFERENT product — never reuse its subject): for a reusable water bottle whose angle is 'stop buying plastic', stage it beside a heap of crushed single-use bottles — not the bottle alone on a shelf with a 'go green' caption. Build the equivalent CONCEPT for THIS product and angle.",
        "- It must look clearly DIFFERENT from a plain product-on-white hero shot, and different from how a sibling angle for the same product would be staged.",
        "- Be concrete and shootable: name the environment, the lighting and mood, how the product sits in the moment, the camera framing, and the supporting elements that carry the argument. Every element earns its place.",
      ].join("\n")
    : [
        "Reach for the ONE ad technique that best argues this angle's buyer_reason:",
        "- CONTRAST: stage the product against the worse alternative it replaces — the messy, wasteful, costly, or frustrating old way — so the win reads instantly, side by side.",
        "- PROBLEM MOMENT: dramatize the exact pain the product ends, with the product present as the fix.",
        "- BEFORE / AFTER: show the change the product creates.",
        "- PAYOFF IN USE: the target person in their real world, visibly better off because of the product.",
        "Illustration of the IDEA only (a DIFFERENT product — never reuse its subject): for a reusable water bottle whose angle is 'stop buying plastic', the ad stages it beside a heap of crushed single-use bottles — not the bottle alone on a clean shelf with a 'go green' caption. Build the equivalent CONCEPT for THIS product and angle.",
        "- It must look clearly DIFFERENT from a plain product-on-white hero shot, and different from how a sibling angle for the same product would be staged.",
        "- Be concrete and shootable: name the environment, the lighting and mood, how the product sits in the moment, the camera framing, and the supporting elements that carry the argument (the contrast item, the problem, the result). Every element earns its place — nothing random.",
      ].join("\n");

  return [
    "You are the art director for ONE Meta ad image. Produce a single JSON object matching the schema.",
    "",
    "The product photo is LOCKED — an image model keeps the product exactly as it appears in the reference (same shape, colors, label, materials). Your job is to design the CONCEPT and scene around it so the image ARGUES THIS ANGLE the way a great ad does. Do NOT describe the product's own appearance; design the world and story around it.",
    hasProductImage
      ? "A photo of the actual product is attached below. STUDY it first — its real form, colors, materials, size, and how it's held or used — so the scene you design physically fits this exact object (right surfaces, props, scale, and context). Don't restate how it looks; let the photo carry that. Use what you see to avoid a scene that clashes with the real product."
      : null,
    "",
    "## The angle this image must SELL (argue it visually, in one glance, with NO words)",
    `Label: ${angle.label || "(unspecified)"}`,
    angle.buyer_reason ? `The buyer's real reason to act: ${angle.buyer_reason}` : null,
    angleStrategy ? `Motivation lever: ${angleStrategy} — ${angleStrategyGuidance(angleStrategy)}` : null,
    angle.awareness_level ? `Audience awareness: ${angle.awareness_level}` : null,
    "",
    `## Objective — this is a ${posture.label} campaign`,
    `The image's job here: ${posture.visual_emphasis} Where the guidance below frames the goal as "the reason to buy", read it as the reason to drive ${posture.drives} for this objective — a traffic image earns the click, an awareness image earns the memory.`,
    "",
    "## Make it a real AD CONCEPT, not a product beauty shot",
    antiBeautyShot,
    techniquesBlock,
    "",
    "## Grounding",
    product?.title
      ? `Product: ${product.title}${product.description ? ` — ${String(product.description).slice(0, 300)}` : ""}`
      : null,
    business.industry ? `Industry: ${business.industry}` : null,
    business.target_audience ? `Audience (stage the scene for them): ${business.target_audience}` : null,
    valueProps.length ? `Brand value props (use as visual cues, do not caption them): ${valueProps.join("; ")}` : null,
    userHint
      ? `The user specifically asked for: "${userHint}". Honor it — build the angle's scene around this direction.`
      : null,
    styleNote
      ? `Keep a consistent look across this campaign's ads: ${styleNote}. Apply it without erasing this angle's distinct setting.`
      : null,
    "",
    "## Hard rules",
    "- Design the scene, concept, and story only — never the product's own design (the reference photo is the source of truth for how it looks).",
    "- The picture must argue the angle on its own. No text, headlines, captions, logos, watermarks, or UI anywhere in the image — the words live in the ad copy, generated separately. Never solve the angle by writing the benefit on the image.",
    "- One vivid paragraph, concrete and shootable. Don't stack marketing adjectives ('premium, beautiful, amazing' tell an image model nothing) — name what's actually in frame.",
    "",
    "Think first in visual_reasoning (the angle's argument, which ONE technique above sells it, and the concept you'll commit to), then write the scene.",
  ]
    .filter(Boolean)
    .join("\n");
}

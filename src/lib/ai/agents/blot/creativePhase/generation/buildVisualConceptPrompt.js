/**
 * Build the prompt for the per-angle visual-concept generator — the IMAGE
 * counterpart to buildAdPrompt.
 *
 * The copy track translates an angle's strategy into words. Without a matching
 * step, the image track only ever saw the angle's short LABEL, so every angle
 * got the same generic product-on-white hero shot. This turns the SAME angle
 * into a concrete SCENE so each ad looks distinct and on-message.
 *
 * Aesthetic bar: a NATIVE Meta feed ad, not a cinematic product film. The image
 * model already renders beautifully from a short, plain brief — so we keep the
 * direction light and steer AWAY from movie-still styling (heavy color grade,
 * moody studio drama, glow). The art director also DECIDES whether a few words
 * belong on the image (overlay_text) — many strong static ads carry a short line
 * or offer.
 *
 * Pure + side-effect free (mirrors buildAdPrompt) so it's unit-testable without a
 * model call. The product stays locked by the image model from the reference
 * photo — this describes the WORLD around it, never the product's own appearance.
 */

import { angleStrategyGuidance } from "./frameworks.js";
import { creativeObjectivePosture } from "./creativeObjectivePosture.js";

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

  return [
    "You are the art director for ONE Meta ad image. Produce a single JSON object matching the schema.",
    "",
    "The product photo is LOCKED — an image model keeps the product exactly as it appears in the reference (same shape, colors, label, materials). You design only the scene AROUND it, never the product's own appearance.",
    hasProductImage
      ? "A photo of the actual product is attached below. STUDY it first — its real form, colors, materials, and scale — so the scene physically fits this exact object. Don't restate how it looks; the photo carries that."
      : null,
    "",
    "## The angle this image sells",
    `Label: ${angle.label || "(unspecified)"}`,
    angle.buyer_reason ? `The buyer's real reason to act: ${angle.buyer_reason}` : null,
    angleStrategy ? `Motivation lever: ${angleStrategy} — ${angleStrategyGuidance(angleStrategy)}` : null,
    angle.awareness_level ? `Audience awareness: ${angle.awareness_level}` : null,
    "",
    `## Objective — this is a ${posture.label} campaign`,
    `The image's job here: ${posture.visual_emphasis}`,
    "",
    "## Make it a real ad, not a plain product shot",
    "Show the angle's argument in one glance. Pick the ONE idea that best sells this angle: the product used in a real moment (payoff in use), staged next to the worse alternative (contrast), the problem it ends (problem moment), or the before/after change. It should look clearly different from a plain product-on-white hero shot.",
    "",
    "## Keep it NATIVE — a real feed photo, not a movie still",
    "It must look like a real photo someone would scroll past in their feed: clean, natural, even light and an everyday setting. Do NOT art-direct it like a film — no cinematic color grading, no teal/orange tint, no heavy shadows or dark drama, no glow or lens flare, no staged studio theatrics.",
    "",
    "## Grounding",
    product?.title
      ? `Product: ${product.title}${product.description ? ` — ${String(product.description).slice(0, 300)}` : ""}`
      : null,
    business.industry ? `Industry: ${business.industry}` : null,
    business.target_audience ? `Audience (stage the scene for them): ${business.target_audience}` : null,
    valueProps.length ? `Brand value props (show them, don't caption them): ${valueProps.join("; ")}` : null,
    userHint
      ? `The user specifically asked for: "${userHint}". Honor it — build the angle's scene around this direction.`
      : null,
    styleNote
      ? `Keep a consistent look across this campaign's ads: ${styleNote}. Apply it without erasing this angle's distinct setting.`
      : null,
    "",
    "## Words on the image — your call",
    'Decide whether a few words ON the image make this a stronger ad. Many great static ads carry one short line or offer (e.g. "50% OFF", "Never scrub again"). If it helps THIS ad, put that short line in overlay_text (a few words, no sentences). If the picture lands on its own, leave overlay_text empty. Keep the scene itself free of text — the words go in overlay_text, never baked into the scene description.',
    "",
    "## Keep it simple",
    "Write ONE short, plain paragraph (1-3 sentences) describing only the scene around the product — never its design. Name what's actually in frame: the setting, the props, how the product is used. Don't stack marketing adjectives ('premium, beautiful, amazing' tell an image model nothing). No logos or watermarks.",
    "",
    "Think first in visual_reasoning (which ONE idea sells the angle), then write the scene and decide overlay_text.",
  ]
    .filter(Boolean)
    .join("\n");
}

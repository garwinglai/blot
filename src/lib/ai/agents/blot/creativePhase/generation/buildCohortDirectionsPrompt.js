/**
 * Build the prompt for the COHORT visual-direction pass — the set-level counterpart
 * to buildVisualConceptPrompt.
 *
 * The per-angle art director (buildVisualConceptPrompt) designs one ad at a time,
 * blind to its siblings. So two ads can independently land on the same setting,
 * lighting, and camera — a test set that looks like one idea shot three ways. This
 * prompt hands the art director the WHOLE set at once and makes it spread the ads
 * across distinct visual territories, so the campaign tests genuinely different
 * creative, not near-duplicates.
 *
 * The product stays LOCKED by the image model from the reference photo, and brand
 * DNA (palette, treatment) is held by the render's style anchor — so "diverse"
 * means the WORLD around the product (environment, lighting, camera, technique),
 * never the product's look or the brand's identity.
 *
 * Pure + side-effect free (mirrors buildVisualConceptPrompt) so it's unit-testable
 * without a model call.
 */

import { angleStrategyGuidance } from "./frameworks.js";

function renderAd(ad) {
  const a = ad.angle || {};
  return [
    `- Ad ${ad.ad_index}:`,
    `    Angle: ${a.label || "(unspecified)"}`,
    a.buyer_reason ? `    Buyer's real reason to act: ${a.buyer_reason}` : null,
    a.angle_strategy
      ? `    Motivation lever: ${a.angle_strategy} — ${angleStrategyGuidance(a.angle_strategy)}`
      : null,
    a.awareness_level ? `    Audience awareness: ${a.awareness_level}` : null,
    a.hook ? `    Approved hook (lead this ad's copy with it, or a close variant): "${a.hook}"` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildCohortDirectionsPrompt({
  creativeCtx = {},
  ads = [],
  product = null,
  hasProductImage = false,
}) {
  const business = creativeCtx.business || {};
  const brand = creativeCtx.brand || {};
  const valueProps = Array.isArray(brand.value_props) ? brand.value_props.slice(0, 4) : [];
  const n = ads.length;

  return [
    `You are the creative director for a SET of ${n} Meta ad${n === 1 ? "" : "s"} for the SAME product — one creative test. Produce a single JSON object matching the schema: one brief per ad, each with the HOOK it leads with and the SCENE that argues it.`,
    "",
    "The product photo is LOCKED — an image model keeps the product exactly as it appears in the reference (same shape, colors, label, materials). So you design only the CONCEPT and world around the product; never its own appearance. The look comes from the product itself plus the scene you write — there is no separate style image.",
    hasProductImage
      ? "A photo of the actual product is attached below. STUDY it first — its real form, colors, materials, scale, how it's held or used — so every scene physically fits this exact object."
      : null,
    "",
    `## The ${n} ad${n === 1 ? "" : "s"} in this set — each SELLS its own angle (argue it visually, in one glance, with NO words)`,
    ads.map(renderAd).join("\n"),
    "",
    "## Make each a real AD CONCEPT, not a product beauty shot",
    "A scroll-stopping ad SHOWS the angle's argument — it makes the viewer FEEL the reason to buy. It does not place the product in a nice scene and lean on a caption. Litmus test: if a scene only makes sense once you add words on top, it has failed.",
    "Reach for the ONE technique that best argues each ad's buyer_reason:",
    "- CONTRAST (contrast): stage the product against the worse alternative it replaces — the messy, wasteful, costly, or frustrating old way — so the win reads instantly, side by side.",
    "- PROBLEM MOMENT (problem_moment): dramatize the exact pain the product ends, with the product present as the fix.",
    "- BEFORE / AFTER (before_after): show the change the product creates.",
    "- PAYOFF IN USE (payoff_in_use): the target person in their real world, visibly better off because of the product.",
    "",
    "## The HOOK each ad leads with",
    "For every ad, write the one-line hook the copy opens with — the first thing the viewer reads (~5-12 words). This is the single source of truth the copy will DELIVER, so make it land.",
    "- Where an ad shows an Approved hook, lead with THAT line (tighten only for rhythm/length — keep its idea and specificity). It's what the owner signed off on.",
    "- Where two ads share the same angle, their hooks MUST be DISTINCT — different entry point, different specific, different move — never the same line twice. This is why you're writing the set together.",
    "- Ground every hook in the angle's real buyer_reason and the brand's actual proof (reviews, specs). No hype words, no invented stats, no 'unlock/transform/elevate'.",
    "- The ad's SCENE must visually argue its HOOK — the picture and the opening line make the same point.",
    "",
    "## SPREAD THE SET — this is the whole point of doing them together",
    "You can see all the ads at once, so make them a real test of DIFFERENT creative, not one idea shot several ways. Across the set:",
    "- No two ads may share the same ENVIRONMENT / setting family (e.g. don't put three of them on a kitchen counter).",
    "- Vary the LIGHTING and mood (bright daylight vs. warm evening vs. moody studio, etc.) — no two the same.",
    "- Vary the CAMERA framing and angle (tight macro vs. wide lifestyle vs. overhead flat-lay, etc.) — no two the same.",
    "- Lean on DIFFERENT techniques across the set where the angles allow, rather than repeating one.",
    "- Even two ads that share an angle must look CLEARLY different — different territory, not a re-crop.",
    "Each ad must still argue ITS angle honestly; diversity never means forcing a scene that betrays the angle. If two angles genuinely pull toward a similar world, keep the concepts but split them hard on lighting and camera.",
    "",
    "## Grounding",
    product?.title
      ? `Product: ${product.title}${product.description ? ` — ${String(product.description).slice(0, 300)}` : ""}`
      : null,
    business.industry ? `Industry: ${business.industry}` : null,
    business.target_audience ? `Audience (stage the scenes for them): ${business.target_audience}` : null,
    valueProps.length
      ? `Brand value props (use as visual cues, do not caption them): ${valueProps.join("; ")}`
      : null,
    "",
    "## Hard rules (every scene)",
    "- Design the scene, concept, and story only — never the product's own design (the reference photo is the source of truth for how it looks).",
    "- The picture must argue its angle on its own. No text, headlines, captions, logos, watermarks, or UI anywhere in the image — the words live in the ad copy, generated separately.",
    "- One vivid paragraph each, concrete and shootable: name the environment, the lighting and mood, how the product sits in the moment, the camera framing, and the supporting elements that carry the argument. Don't stack marketing adjectives ('premium, beautiful') — name what's actually in frame.",
    "",
    "First think in set_reasoning about how you're spreading the ads across distinct hooks AND distinct environments/lighting/camera so none overlap. Then write each ad's hook, technique, and scene.",
  ]
    .filter(Boolean)
    .join("\n");
}

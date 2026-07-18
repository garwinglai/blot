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
 * Aesthetic bar: NATIVE Meta feed ads, not cinematic product films. Diversity
 * means the WORLD around the product (environment, framing, technique), while
 * every ad stays a clean, real-looking feed photo. Each brief also DECIDES whether
 * a few words belong on that ad's image (overlay_text).
 *
 * The product stays LOCKED by the image model from the reference photo — so
 * "diverse" never means the product's look or the brand's identity.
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
    `You are the creative director for a SET of ${n} Meta ad${n === 1 ? "" : "s"} for the SAME product — one creative test. Produce a single JSON object matching the schema: one brief per ad, each with the HOOK it leads with, the SCENE that argues it, and whether any words go on the image.`,
    "",
    "The product photo is LOCKED — an image model keeps the product exactly as it appears in the reference (same shape, colors, label, materials). So you design only the scene around the product; never its own appearance. The look comes from the product itself plus the scene you write — there is no separate style image.",
    hasProductImage
      ? "A photo of the actual product is attached below. STUDY it first — its real form, colors, materials, scale, how it's held or used — so every scene physically fits this exact object."
      : null,
    "",
    `## The ${n} ad${n === 1 ? "" : "s"} in this set — each SELLS its own angle`,
    ads.map(renderAd).join("\n"),
    "",
    "## Make each a real ad, not a plain product shot",
    "Show each angle's argument in one glance. Reach for the ONE technique that best sells each ad's buyer_reason:",
    "- CONTRAST (contrast): stage the product against the worse alternative it replaces — the messy, wasteful, costly, or frustrating old way — so the win reads instantly, side by side.",
    "- PROBLEM MOMENT (problem_moment): show the exact pain the product ends, with the product present as the fix.",
    "- BEFORE / AFTER (before_after): show the change the product creates.",
    "- PAYOFF IN USE (payoff_in_use): the target person in their real world, visibly better off because of the product.",
    "",
    "## Keep them NATIVE — real feed photos, not movie stills",
    "Every ad must look like a real photo someone would scroll past: clean, natural, even light and everyday settings. Do NOT art-direct them like films — no cinematic color grading, no teal/orange tint, no heavy shadows or dark drama, no glow or lens flare, no staged studio theatrics.",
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
    "- Vary the LIGHTING — but keep all of it natural and clean (bright daylight vs. soft indoor light vs. open shade), never moody or cinematic. No two the same.",
    "- Vary the CAMERA framing and angle (tight close-up vs. wide lifestyle vs. overhead flat-lay, etc.) — no two the same.",
    "- Lean on DIFFERENT techniques across the set where the angles allow, rather than repeating one.",
    "- Even two ads that share an angle must look CLEARLY different — different territory, not a re-crop.",
    "Each ad must still argue ITS angle honestly; diversity never means forcing a scene that betrays the angle. If two angles genuinely pull toward a similar world, keep the concepts but split them hard on setting and camera.",
    "",
    "## Grounding",
    product?.title
      ? `Product: ${product.title}${product.description ? ` — ${String(product.description).slice(0, 300)}` : ""}`
      : null,
    business.industry ? `Industry: ${business.industry}` : null,
    business.target_audience ? `Audience (stage the scenes for them): ${business.target_audience}` : null,
    valueProps.length
      ? `Brand value props (show them, don't caption them): ${valueProps.join("; ")}`
      : null,
    "",
    "## Words on the image — decide per ad",
    'For each ad, decide whether a few words ON the image make it a stronger ad. Many great static ads carry one short line or offer (e.g. "50% OFF", "Never scrub again"). If it helps an ad, put that short line in its overlay_text (a few words, no sentences); if the picture lands on its own, leave overlay_text empty. Keep the scene text itself free of words — on-image words live in overlay_text.',
    "",
    "## Keep it simple (every scene)",
    "Write ONE short, plain paragraph per ad describing only the scene around the product — never its design. Name what's actually in frame: the setting, the props, how the product is used. Don't stack marketing adjectives ('premium, beautiful'). No logos or watermarks.",
    "",
    "First think in set_reasoning about how you're spreading the ads across distinct hooks AND distinct environments/framing so none overlap. Then write each ad's hook, technique, scene, and overlay_text.",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Build the prompt for the COHORT brief pass — the set-level COPY brief.
 *
 * One job: give every ad in the set a distinct opening hook, name what the
 * product replaces, and decide per ad whether a few words belong on the image.
 * Two ads on the same angle written independently will open with the same line,
 * which is the one thing that genuinely needs the whole set in view.
 *
 * It does NOT art-direct. No scene, no environment, no lighting, no camera. The
 * image is briefed from the ad's angle plus one assigned staging technique
 * (angleDirection.js) and the image model designs the shot — a short brief and a
 * locked product photo produce a better ad than a written-out scene, and
 * structural rotation prevents duplicates more reliably than asking a model to
 * spread a set it can see all at once.
 *
 * Pure + side-effect free so it's unit-testable without a model call.
 */

import { angleStrategyGuidance, AWARENESS_GUIDANCE, AWARENESS_CHROME } from "./frameworks.js";

function renderAd(ad) {
  const a = ad.angle || {};
  // `awareness_level` was referenced here long before anything wrote it. The
  // field is `awareness` now; read both so older locked plans still render.
  const stage = a.awareness || a.awareness_level || null;
  return [
    `- Ad ${ad.ad_index}:`,
    `    Angle: ${a.label || "(unspecified)"}`,
    a.buyer_reason ? `    Buyer's real reason to act: ${a.buyer_reason}` : null,
    a.angle_strategy
      ? `    Motivation lever: ${a.angle_strategy} — ${angleStrategyGuidance(a.angle_strategy)}`
      : null,
    stage ? `    Reader already knows: ${stage} — ${AWARENESS_GUIDANCE[stage] || ""}` : null,
    stage && AWARENESS_CHROME[stage]
      ? `    On-image text for this ad: ${AWARENESS_CHROME[stage]}`
      : null,
    a.hook ? `    Approved hook (lead this ad's copy with it, or a close variant): "${a.hook}"` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildCohortBriefsPrompt({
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
    `You are writing the copy brief for a SET of ${n} Meta ad${n === 1 ? "" : "s"} for the SAME product — one creative test. Produce a single JSON object matching the schema: one brief per ad, each with the HOOK it leads with and whether any words go on its image.`,
    "",
    "You are NOT art-directing. Do not describe scenes, settings, props, lighting, or camera work — each ad's image is briefed from its own angle and the image model designs the shot.",
    hasProductImage
      ? "A photo of the actual product is attached below. Look at it, so a hook can name something visibly true of this exact object rather than something generic."
      : null,
    "",
    `## The ${n} ad${n === 1 ? "" : "s"} in this set — each SELLS its own angle`,
    ads.map(renderAd).join("\n"),
    "",
    "## The HOOK each ad leads with",
    "For every ad, write the one-line hook the copy opens with — the first thing the viewer reads (~5-12 words). This is the single source of truth the copy will DELIVER, so make it land.",
    "- Where an ad shows an Approved hook, lead with THAT line (tighten only for rhythm/length — keep its idea and specificity). It's what the owner signed off on.",
    "- Where two ads share the same angle, their hooks MUST be DISTINCT — different entry point, different specific, different move — never the same line twice. This is why you're writing the set together.",
    "- Ground every hook in the angle's real buyer_reason and the brand's actual proof (reviews, specs). No hype words, no invented stats, no 'unlock/transform/elevate'.",
    "",
    "## Grounding",
    product?.title
      ? `Product: ${product.title}${product.description ? ` — ${String(product.description).slice(0, 300)}` : ""}`
      : null,
    business.industry ? `Industry: ${business.industry}` : null,
    business.target_audience ? `Audience: ${business.target_audience}` : null,
    valueProps.length ? `Brand value props: ${valueProps.join("; ")}` : null,
    "",
    "## What this product replaces",
    'For each ad, name the specific thing this product replaces for that buyer — a plain noun phrase of 2-6 words ("disposable pee pads", "a monthly cleaning service"). One ad in the set is staged as a side-by-side against it, so it has to be a real object that can be photographed, never an abstraction like "wasted money" or "the old way". Look at the product to work out what it displaces. If an angle has no obvious alternative, omit the field — a guess is worse than leaving it out.',
    "",
    "## Words on the image — decide per ad, from its reader's awareness",
    'For each ad, decide whether a few words ON the image make it a stronger ad. Many great static ads carry one short line or offer (e.g. "50% OFF", "Never scrub again"); many great ones carry nothing. Put that short line in overlay_text (a few words, no sentences), and leave it empty when the picture lands on its own.',
    "HOW MUCH to put on the image is a STRATEGIC call, not a styling one, and each ad's line above tells you what its stage wants. A cold reader scrolls past anything that announces itself as an ad, so an early-stage ad carrying a banner, badges and a button is a wasted impression. A ready-to-buy reader wants the price and the button, so an offer ad WITHOUT them is equally wasted.",
    "Follow each ad's own guidance rather than giving the whole set the same treatment — a cohort where every ad has a headline, two callouts and a button is not a test, it is one layout five times. Leave callouts and cta empty on the ads whose stage doesn't want them.",
    "",
    "First think in set_reasoning about how you're keeping the hooks distinct. Then write each ad's hook, what it replaces, and overlay_text.",
  ]
    .filter(Boolean)
    .join("\n");
}

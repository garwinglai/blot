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
import { languageDirective } from "./languageDirective";

function renderAd(ad) {
  const a = ad.angle || {};
  // `awareness_level` was referenced here long before anything wrote it. The
  // field is `awareness` now; read both so older locked plans still render.
  const stage = a.awareness || null;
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
    // ⚠️ LOCKED, NOT "OR A CLOSE VARIANT". It said the latter, and a close variant is what
    // came back: an approved "$2,000 a month" shipped as "a monthly retainer" while the
    // picture still said $2,000. planCohortBriefs now copies this string back verbatim after
    // the call, so this line tells the model the truth about what happens to its answer.
    a.hook ? `    LOCKED hook (the owner approved this exact line — repeat it back character for character): "${a.hook}"` : null,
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
    "",
    // overlay_text from this pass is rendered INTO the picture, so the language
    // rule has to reach here and not just the body-copy prompt.
    languageDirective(creativeCtx?.market) || null,
    hasProductImage
      ? "A photo of the actual product is attached below. Look at it, so a hook can name something visibly true of this exact object rather than something generic."
      : null,
    "",
    `## The ${n} ad${n === 1 ? "" : "s"} in this set — each SELLS its own angle`,
    ads.map(renderAd).join("\n"),
    "",
    "## The HOOK each ad leads with",
    "For every ad, write the one-line hook the copy opens with — the first thing the viewer reads (~5-12 words). This is the single source of truth the copy will DELIVER, so make it land.",
    "- Where an ad shows a LOCKED hook, copy it into `hook` EXACTLY as written — every word, every number, every punctuation mark. Do not tighten it, modernise it, soften a price, or swap a specific figure for a general phrase. It is what the owner signed off on, it is already on that ad's picture, and it is restored verbatim after you answer, so changing it only makes your other fields disagree with it. Write `overlay_text`, `callouts` and `reassurance` to sit WITH that line.",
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
    "## Words on the image — every ad gets some",
    'Write an overlay_text for essentially EVERY ad. A feed gives you well under a second and the primary text above the image gets truncated to "... See more", so an image with no words on it says nothing. Keep it short — a few words, no sentences. A figure belongs in it only when it is one of this advertiser\'s own; otherwise the line carries the argument in words.',
    "What changes between ads is not WHETHER there are words but WHAT KIND, and each ad's line above says what its reader wants. A cold reader scrolls past anything that looks like a brand ad — but a scrawled note, a blunt stat or a caption reads as native and still lands. A ready-to-buy reader wants the price and a button. Match the ad, not the set.",
    "The extras are where you differ: callouts and reassurance are for the ads whose stage is close to buying, because what stops a ready reader is risk. Leave them empty on the colder ads. A cohort where all five carry a headline, two callouts and a reassurance line is not a test, it is one layout five times.",
    "",
    "First think in set_reasoning about how you're keeping the hooks distinct. Then write each ad's hook, what it replaces, and overlay_text.",
  ]
    .filter(Boolean)
    .join("\n");
}

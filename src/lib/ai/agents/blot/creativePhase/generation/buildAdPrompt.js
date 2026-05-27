/**
 * Per-ad prompt builder for the creative-phase generator.
 *
 * ## Slot-architecture v1 (2026-05-26)
 *
 * The prompt is now SLOT-DRIVEN. Instead of asking the model for "a body
 * about angle X" (which produces generic ad-speak because the LLM defaults
 * to its training-data slop distribution), the prompt:
 *
 *   1. States the framework (PAS for v1 — picked from angle.awareness_level
 *      via frameworks.frameworkForAwareness).
 *   2. Asks for chain-of-thought FIRST (strategy_reasoning).
 *   3. Asks for the body as a slot breakdown with one entry per slot.
 *   4. Each slot's purpose is injected verbatim from the framework
 *      ("Sentence 1 (PROBLEM): Name the specific pain...").
 *   5. Anti-slop exclusion list is explicit, not implied.
 *   6. Tone default = "smart founder texting a friend" — strips the LLM's
 *      default agency-creative voice.
 *   7. Length is char-based with hard caps at Meta's API limit + soft
 *      targets at Meta's display threshold. No word counts.
 *
 * Meta-native field mapping:
 *   - primary_text       → Meta `bodies[0]`  (long body, slot-built)
 *   - primary_text_short → Meta `bodies[1]`  (short body, optional)
 *   - headline           → Meta `titles[0]`
 *   - description        → Meta `descriptions[0]` (optional)
 *   - cta                → Meta `call_to_action_types[0]`
 */

import { formatBrandContext } from "@/lib/brand/formatBrandContext";
import {
  frameworkForAngle,
  headlineStrategyGuidance,
  angleStrategyGuidance,
} from "./frameworks.js";
import { META_LIMITS } from "./metaLimits.js";

const GLOBAL_SLOP_BLOCKLIST = [
  "unlock", "transform", "elevate", "discover", "journey",
  "game-changer", "next-level", "revolutionize", "empower",
  "—",  // em dash
  ";",  // semicolon
];

// Phrases that LLMs default to because they sound deep but say nothing.
// Listing them explicitly as an exclusion costs ~50 tokens and kills 30%
// of slop output by itself.
const ANTI_SLOP_PHRASES = [
  "Transform your X",
  "Discover the secret to Y",
  "Unlock your potential",
  "Premium quality",
  "Get yours today",
  "Take the first step",
  "Made for [adjective] [noun]",
  "The kind of [noun] that...",
  "For people who [verb]",
  "Done settling for...",
  "Actually want...",
  "The one that...",
];

const VOICE_ANCHOR_PRIORITY = `
You have the following voice anchors, in order of authority for this brand:
  1. brand_voice_examples (highest — user-curated voice samples)
  2. customer reviews (real customer voice; concrete language)
  3. past winning angles (proven for this product)
  4. landing_page excerpts (brand's self-description)
  5. product description
  6. brand_voice rules + tone_descriptors (declared rules)

Use the highest-authority signal available as your primary voice anchor.
Triangulate with lower-authority signals to fill gaps.
If signals conflict, lean on the higher-authority signal. Don't paper over it.
Never fabricate quotes, stats, or claims not present in this context.
`.trim();

const DEFAULT_TONE = `
## Default tone

Write like a smart founder texting a friend who just asked about this product.
Not like an agency creative writing for a billboard. Not like a marketer trying
to sound "premium." Direct, concrete, useful. Use the second person ("you"),
contractions, and the rhythm of normal speech. If a sentence sounds like it
belongs on a brochure, rewrite it.
`.trim();

export function buildAdPrompt({ ctx, angle, adIndex, priorAdsInAngle = [] }) {
  const business = ctx.business || {};
  const brand = ctx.brand || {};
  const product = ctx.product || null;

  // Pick the framework from the angle FIRST (user-approved at proposal
  // time), then awareness fallback. The angle's body_framework is the
  // load-bearing decision the user reviewed — generation must honor it.
  const framework = frameworkForAngle(angle);
  const headlineStrategy = angle?.headline_strategy || null;
  const angleStrategy = angle?.angle_strategy || null;

  const brandContext = formatBrandContext(
    {
      business_name: business.name,
      industry: business.industry,
      target_audience: business.target_audience,
      website_url: business.source_url,
      brand_voice: brand.voice,
      tone_descriptors: brand.tone_descriptors,
      value_props: brand.value_props,
      words_to_avoid: brand.words_to_avoid,
      ad_guidance: brand.ad_guidance,
      brand_voice_examples: brand.voice_examples,
      pain_points: brand.pain_points,
      use_cases: brand.use_cases,
      brand_story: brand.story,
      positioning_notes: brand.positioning,
      restricted_topics: brand.restricted_topics,
    },
    { mode: "creative" },
  );

  const voiceAnchorBlock = renderVoiceAnchors(ctx.voice_anchors || []);
  const priorAdsBlock = renderPriorAds(priorAdsInAngle);
  const gapBlock = renderGaps(ctx.gaps || []);
  const slopBlocklist = [
    ...GLOBAL_SLOP_BLOCKLIST,
    ...(brand.words_to_avoid || []),
  ].join(", ");

  const slotBlock = renderFrameworkSlots(framework);
  const fewShot = renderFewShot(framework);

  return [
    `Generate copy for ONE Meta ad. Produce a single JSON object matching the schema.`,
    "",
    "## How to think (do this in strategy_reasoning, BEFORE writing the fields)",
    `1. Confirm the audience awareness level: ${angle.awareness_level || "(unknown — assume problem-aware)"}`,
    `2. Confirm the framework you'll use: ${framework.id} — ${framework.name}`,
    `3. For each slot in the framework, name the voice anchor or brand fact you'll cite (or "none" if the slot doesn't require citation).`,
    `4. Plan how to differentiate from prior ads in this angle (see Ad position below).`,
    `5. THEN write the slot breakdown and the other fields.`,
    "",
    "## Angle (every line must follow this)",
    `Label: ${angle.label}`,
    angleStrategy
      ? `Angle strategy (the motivation this entire ad attacks): ${angleStrategy} — ${angleStrategyGuidance(angleStrategy)}\n  Every slot must serve this lever. PROBLEM names a pain in this lever's terms; MECHANISM proves resolution against this lever; STAKE closes around this lever's promise.`
      : null,
    angle.framework ? `Framework (from angle): ${angle.framework}` : null,
    `Body framework to USE: ${framework.id} (${framework.name})`,
    angle.awareness_level ? `Awareness level: ${angle.awareness_level}` : null,
    angle.rationale ? `Rationale: ${angle.rationale}` : null,
    "",
    "## Body structure — fill each slot in order",
    slotBlock,
    "",
    "Emit the body as primary_text_breakdown: an array with one entry per slot above, in order. Each entry has { slot, text, source }. The schema-required primary_text field must equal the breakdown's text values joined by single spaces.",
    "",
    fewShot,
    "",
    "## Ad position",
    `This is ad ${adIndex + 1} within this angle.`,
    priorAdsInAngle.length > 0
      ? `Prior ads in this angle have already used these opening lines. Your PROBLEM slot must open differently (different proof type, different specificity, different emotion):`
      : "This is the first ad in the angle. Set the voice for the rest.",
    priorAdsBlock,
    "",
    "## Voice anchor priority",
    VOICE_ANCHOR_PRIORITY,
    "",
    voiceAnchorBlock,
    "",
    "## Brand context",
    brandContext || "(no brand context available)",
    product ? `\n## Product\n${product.title}${product.description ? `\n${product.description}` : ""}` : null,
    "",
    DEFAULT_TONE,
    "",
    "## Length guidance — be as concise as possible",
    `Meta truncates copy past these display thresholds with "...See more" / "…":`,
    `- primary_text: aim for ≤${META_LIMITS.primary_text.display_max} chars. Hard cap ${META_LIMITS.primary_text.api_max}.`,
    `- primary_text_short: aim for ≤${META_LIMITS.primary_text_short.display_max} chars. Hard cap ${META_LIMITS.primary_text_short.api_max}.`,
    `- headline: aim for ≤${META_LIMITS.headline.display_max} chars. Hard cap ${META_LIMITS.headline.api_max}.`,
    `- description: aim for ≤${META_LIMITS.description.display_max} chars. Hard cap ${META_LIMITS.description.api_max}.`,
    `Anything past the display threshold is wasted copy — readers don't tap "See more". If your slot needs one more word to land the proof, fine, go a little over. But ruthlessly cut filler. One concrete sentence > two vague ones.`,
    "",
    "## Hard rules",
    `- DO NOT use these words/punctuation: ${slopBlocklist}`,
    `- DO NOT use these patterns (they sound deep but say nothing):`,
    ...ANTI_SLOP_PHRASES.map((p) => `    • ${p}`),
    `- Every "specific claim" (number, time, percentage, material, named feature) must be traceable to a voice anchor or brand fact. Set the slot's "source" field to "review:<id>" or "brand_fact:<key>" or "product:<field>". Never fabricate.`,
    `- CTA: pick from the Meta enum. Match awareness level: SHOP_NOW/ORDER_NOW for product-aware+, LEARN_MORE/SEE_MORE for problem-aware, SIGN_UP for lead/list.`,
    "",
    "## Headline",
    `One concrete sentence under ${META_LIMITS.headline.display_max} chars.`,
    headlineStrategy
      ? `Strategy locked at angle time: ${headlineStrategy}. ${headlineStrategyGuidance(headlineStrategy)} Use this strategy — the user approved it.`
      : `Apply ONE of these strategies (pick the one the angle + anchors support best):
- Number anchor: lead with a specific number ("3-second cleanup", "97% absorbent").
- Contradiction: name what's expected then break it ("Pads that smell like nothing").
- Question: a real user question, not rhetorical ("Why do most pads leak?").
- Identity: address the user's identity ("For owners who hate the smell").
- Counterintuitive: a claim that seems wrong but resolves ("Gets stronger after 8 hours").
- Benefit-specific: direct benefit + ONE specific qualifier ("Softer after 30 washes").`,
    `Forbidden: hollow benefit claims like "Premium quality" or "Best in class".`,
    gapBlock,
    "",
    "Write now. Strategy reasoning FIRST, then the slot breakdown, then the other fields.",
  ].filter(Boolean).join("\n");
}

/**
 * Render the framework's slot list as numbered prompt instructions. The
 * model will produce primary_text_breakdown with these slot names in
 * this order.
 */
function renderFrameworkSlots(framework) {
  const slots = framework?.slots || [];
  if (!slots.length) {
    return "(no slots defined for this framework — write a single PROBLEM slot then stop)";
  }
  return slots.map((s, i) => {
    const cite = s.requires_citation
      ? ' [REQUIRES CITATION — set source field to "review:<id>" / "brand_fact:<key>" / "product:<field>"]'
      : "";
    return `${i + 1}. ${s.name}${cite}\n   Purpose: ${s.purpose}`;
  }).join("\n\n");
}

/**
 * One worked example per framework. Anchors the model on slot voice +
 * length + citation format. Kept generic enough (pet products) to not
 * steer the user's product-specific output, but concrete enough to show
 * good slot-filling.
 *
 * Anthropic best practice: 1-3 few-shot examples reliably outperform
 * even very long instruction-only prompts for structured output.
 */
function renderFewShot(framework) {
  if (framework?.id !== "PAS") return ""; // v2 will add per-framework few-shots
  return [
    "## Worked example (PAS — pet pee pads, totally different product, copy the STRUCTURE not the words)",
    "",
    "primary_text_breakdown:",
    "  - slot: PROBLEM",
    '    text: "Your pup soaks through cheap pads onto the hardwood every morning."',
    '    source: "review:r_034"',
    "  - slot: AGITATE",
    '    text: "The smell sticks for days no matter how much you scrub."',
    "    source: null",
    "  - slot: MECHANISM",
    '    text: "Our 5-layer lock traps moisture in 3 seconds."',
    '    source: "brand_fact:5_layer_absorbent_lock"',
    "  - slot: STAKE",
    '    text: "Try a pack — full refund if your floors aren\'t dry."',
    "    source: null",
    "",
    'primary_text: "Your pup soaks through cheap pads onto the hardwood every morning. The smell sticks for days no matter how much you scrub. Our 5-layer lock traps moisture in 3 seconds. Try a pack — full refund if your floors aren\'t dry."',
    "",
    'headline: "Pads that lock pee in 3 seconds"  (number-anchor strategy, 33 chars)',
    "",
    'primary_text_short: "Cheap pads soak through. Ours don\'t."  (37 chars)',
    "",
    'cta: "SHOP_NOW"',
    "",
    "Notice: every specific claim (3 seconds, 5 layers) has a source. No 'Transform your floors' or 'Premium pads'. PROBLEM uses the user's review language verbatim. MECHANISM names the actual feature. STAKE includes risk reversal.",
  ].join("\n");
}

function renderVoiceAnchors(anchors) {
  if (!anchors.length) return "## Voice anchors\n(none available — generate conservatively from category norms)";
  const lines = ["## Voice anchors (use in priority order)"];
  for (const a of anchors) {
    lines.push(`\n### ${a.type} (authority: ${a.authority})`);
    if (a.type === "brand_voice_examples") lines.push(...a.examples.map((e) => `- "${e}"`));
    else if (a.type === "reviews") lines.push(...a.reviews.map((r) => {
      const idPart = r.id ? ` [id: review:${r.id}]` : "";
      return `- ${r.rating}★ ${r.verified ? "(verified) " : ""}— "${r.body}"${idPart}`;
    }));
    else if (a.type === "past_winners") {
      if (a.winning_angles.length) lines.push(`Winning angles: ${a.winning_angles.join(", ")}`);
      if (a.losing_angles.length) lines.push(`Losing angles (avoid): ${a.losing_angles.join(", ")}`);
      if (a.creative_insights?.length) lines.push(`Insights:`, ...a.creative_insights.map((i) => `- ${i}`));
    } else if (a.type === "landing_page") lines.push(...a.excerpts.slice(0, 6).map((e) => `- [${e.type}] ${e.text}`));
    else if (a.type === "product_description") lines.push(a.text);
    else if (a.type === "brand_voice") {
      if (a.rules?.length) lines.push(`Rules: ${a.rules.join(", ")}`);
      if (a.tone?.length) lines.push(`Tone: ${a.tone.join(", ")}`);
    }
  }
  return lines.join("\n");
}

function renderPriorAds(priorAds) {
  if (!priorAds.length) return "";
  return priorAds.map((a, i) => `- Ad ${i + 1} opened with: "${a.opening || "(empty)"}"`).join("\n");
}

function renderGaps(gaps) {
  if (!gaps.length) return "";
  const out = ["", "## Be careful — these signals are missing"];
  if (gaps.includes("no_reviews")) out.push("- No real customer reviews available. Don't fabricate quotes or testimonials. Your PROBLEM slot will need to draw from pain_points / landing_page rather than user voice.");
  if (gaps.includes("first_campaign")) out.push("- No past campaign data. Don't claim 'best-seller' or 'most popular' without evidence.");
  if (gaps.includes("sparse_brand_voice")) out.push("- Limited brand voice signal. Stay close to value props verbatim. Conservative tone.");
  if (gaps.includes("no_scraped_pages")) out.push("- No landing page content scraped.");
  if (gaps.includes("no_product_description")) out.push("- No product description. Don't invent product features for the MECHANISM slot.");
  return out.join("\n");
}

/**
 * Per-ad prompt builder for the creative-phase generator.
 *
 * Composes from buildCreativePhaseContext output:
 *   - business + product identity
 *   - voice anchors with explicit authority hierarchy
 *   - the angle this ad belongs to
 *   - prior ads' hooks in the same angle (for differentiation)
 *   - gap-aware "be careful here" instructions
 *   - global slop blocklist
 *
 * Phase 2 ships a single-pass prompt. Phase 4 cleanup splits this into
 * brainstorm + filter + self-critique passes.
 */

import { formatBrandContext } from "@/lib/brand/formatBrandContext";

const GLOBAL_SLOP_BLOCKLIST = [
  "unlock", "transform", "elevate", "discover", "journey",
  "game-changer", "next-level", "revolutionize", "empower",
  "—",  // em dash
  ";",  // semicolon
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

export function buildAdPrompt({ ctx, angle, adIndex, priorAdsInAngle = [] }) {
  const business = ctx.business || {};
  const brand = ctx.brand || {};
  const product = ctx.product || null;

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

  return [
    `Generate copy for one Meta ad. Output a single object matching the schema.`,
    "",
    "## Angle (must follow)",
    `Label: ${angle.label}`,
    angle.framework ? `Framework: ${angle.framework}` : null,
    angle.awareness_level ? `Awareness level: ${angle.awareness_level}` : null,
    angle.rationale ? `Rationale: ${angle.rationale}` : null,
    "",
    "## Ad position",
    `This is ad ${adIndex + 1} within this angle.`,
    priorAdsInAngle.length > 0
      ? `Prior ads in this angle have already used these hooks. Your hook must be materially different (different proof type, different specificity, different emotion):`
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
    "## Hard rules",
    `- DO NOT use these words/punctuation: ${slopBlocklist}`,
    `- No em dashes, no semicolons.`,
    `- Hook: 6-12 words, contains a specific number, name, or noun.`,
    `- Headline: ≤8 words, benefit-led.`,
    `- Two primary text variants: 50-125 words each, materially different framings.`,
    `- CTA: pick from the Meta enum.`,
    `- Reasoning: cite which voice anchors drove your choices.`,
    gapBlock,
    "",
    "Write now.",
  ].filter(Boolean).join("\n");
}

function renderVoiceAnchors(anchors) {
  if (!anchors.length) return "## Voice anchors\n(none available — generate conservatively from category norms)";
  const lines = ["## Voice anchors (use in priority order)"];
  for (const a of anchors) {
    lines.push(`\n### ${a.type} (authority: ${a.authority})`);
    if (a.type === "brand_voice_examples") lines.push(...a.examples.map((e) => `- "${e}"`));
    else if (a.type === "reviews") lines.push(...a.reviews.map((r) => `- ${r.rating}★ ${r.verified ? "(verified) " : ""}— "${r.body}"`));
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
  return priorAds.map((a, i) => `- Ad ${i + 1} hook: "${a.hook || "(empty)"}"`).join("\n");
}

function renderGaps(gaps) {
  if (!gaps.length) return "";
  const out = ["", "## Be careful — these signals are missing"];
  if (gaps.includes("no_reviews")) out.push("- No real customer reviews available. Don't fabricate quotes or testimonials.");
  if (gaps.includes("first_campaign")) out.push("- No past campaign data. Don't claim 'best-seller' or 'most popular' without evidence.");
  if (gaps.includes("sparse_brand_voice")) out.push("- Limited brand voice signal. Stay close to value props verbatim. Conservative tone.");
  if (gaps.includes("no_scraped_pages")) out.push("- No landing page content scraped.");
  if (gaps.includes("no_product_description")) out.push("- No product description. Don't invent product features.");
  return out.join("\n");
}

/**
 * Partial-regen prompt builder. Generates ONLY the requested subfields,
 * passing the current state of the OTHER fields as "keep coherent with
 * these" context so the regenerated text fits inside the existing ad
 * (tone-matched hook stays paired with current headline, etc.).
 *
 * Mirrors buildAdPrompt for brand/voice/angle/slop context — same
 * authority hierarchy, same word lists, same hard rules. Differences:
 *   - Scoped to a subset of fields (one or more of hook, headline,
 *     primary_text, description, cta)
 *   - "Existing ad" block shows current values to anchor tone
 *   - Hard rules only mention the fields actually being regenerated
 *
 * Intentionally NOT a copy of buildAdPrompt — this is the parallel
 * surface for incremental regen. Initial generation and partial regen
 * should share the same context+voice plumbing but stay distinct in
 * their instructions so each prompt stays scoped to its job.
 */

import { formatBrandContext } from "@/lib/brand/formatBrandContext";
import { languageDirective } from "./languageDirective";

const GLOBAL_SLOP_BLOCKLIST = [
  "unlock", "transform", "elevate", "discover", "journey",
  "game-changer", "next-level", "revolutionize", "empower",
  "—",
  ";",
];

const FIELD_LABELS = {
  headline: "Headline",
  primary_text: "Primary text",
  description: "Description",
  cta: "CTA",
};

const FIELD_RULES = {
  headline: "Headline: ≤40 chars, benefit-led, specific (number/contradiction/question/identity). No hollow claims.",
  primary_text: "Primary text: HOOK (scroll-stopper, charged idea first, ≤60 chars, no windup) → PAYOFF (the result they get, not a feature) → PROOF (the feature cashed into why the payoff is real, cite it) → ASK (low-friction next step + guarantee). HOOK + PAYOFF must fit the first 125 chars. Whole body ~200 chars. Concrete, no slop.",
  description: "Description: ≤27 chars. Optional caption.",
  cta: "CTA: pick exactly one from the Meta enum.",
};

export function buildRegenFieldPrompt({
  ctx,
  angle,
  adIndex,
  currentCreative,
  fieldsToRegen,
  priorAdsInAngle = [],
}) {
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
  const slopBlocklist = [
    ...GLOBAL_SLOP_BLOCKLIST,
    ...(brand.words_to_avoid || []),
  ].join(", ");

  const targetFieldList = fieldsToRegen.map((f) => `- ${FIELD_LABELS[f] || f}`).join("\n");
  const targetRules = fieldsToRegen.map((f) => `- ${FIELD_RULES[f] || ""}`).filter((s) => s.length > 2).join("\n");

  return [
    `Regenerate ONE OR MORE fields for an existing Meta ad. Emit ONE strong value per requested field — no alternates.`,
    "Output only the requested fields, plus reasoning. Keep your output tonally and angularly consistent with the rest of the ad shown below.",
    "",
    // A redraft must land in the same language as the ad it is editing.
    languageDirective(ctx?.market) || null,
    "## Fields to regenerate (regenerate these — and ONLY these)",
    targetFieldList,
    "",
    "## Existing ad (current state — keep your output coherent with these unchanged fields)",
    renderCurrentCreative(currentCreative, fieldsToRegen),
    "",
    "## Angle this ad belongs to (must follow — same as initial generation)",
    `Label: ${angle?.label || "Unspecified"}`,
    angle?.framework ? `Framework: ${angle.framework}` : null,
    angle?.awareness_level ? `Awareness level: ${angle.awareness_level}` : null,
    angle?.rationale ? `Rationale: ${angle.rationale}` : null,
    "",
    "## Ad position",
    `This is ad ${adIndex + 1} within this angle.`,
    priorAdsInAngle.length > 0
      ? "Prior ads in this angle. If regenerating the hook, it must differ materially from these in proof type, specificity, or emotion."
      : "First ad in the angle. The regenerated fields set the voice.",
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
    targetRules,
    "- Lead with a scroll-stopping HOOK: the charged idea in the first 5-7 words, no windup, no scene-setting. Then PAYOFF (the result), PROOF (feature + why it's real, cited), ASK (next step + guarantee).",
    "- Reject vague identity-claim patterns: 'for people who X', 'made for Y', 'the kind of [noun]', 'done settling', 'the one', 'actually want'.",
    "- 'Could a competitor in the category say the same thing?' Yes → rewrite to be specific to THIS product.",
    "- If a target char range cramps the meaning, write a strong line slightly outside the range rather than a weak line that hits it.",
    "- Reasoning: cite which voice anchors and angle elements drove your choices.",
    "",
    "Write now. One strong value per requested field.",
  ].filter(Boolean).join("\n");
}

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
If signals conflict, lean on the higher-authority signal.
Never fabricate quotes, stats, or claims not present in this context.
`.trim();

function renderCurrentCreative(creative, fieldsToRegen) {
  if (!creative) return "(no current creative loaded)";
  const c = creative.copy || {};
  const lines = [];
  const skip = new Set(fieldsToRegen);
  lines.push(skip.has("headline") ? "- Headline: (regenerating)" : `- Headline: "${c.headlines?.[0]?.text || "(empty)"}"`);
  lines.push(skip.has("primary_text") ? "- Primary text: (regenerating)" : `- Primary text: "${c.primary_texts?.[0]?.text || "(empty)"}"`);
  lines.push(skip.has("description") ? "- Description: (regenerating)" : `- Description: "${c.descriptions?.[0]?.text || "(empty)"}"`);
  lines.push(skip.has("cta") ? "- CTA: (regenerating)" : `- CTA: ${creative.cta || "(unset)"}`);
  return lines.join("\n");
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

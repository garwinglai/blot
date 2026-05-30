/**
 * Whole-cohort prompt builder.
 *
 * ## Why one prompt for the entire set (2026-05-27)
 *
 * The per-ad prompt (buildAdPrompt) could only show a later ad the *opening
 * line* of earlier ads in the same angle — never their headlines, never ads
 * in other angles. So the model was blind to what already existed and
 * repeated headlines/hooks across the cohort. This prompt hands the model
 * the ENTIRE set at once and makes mutual distinctiveness a hard constraint:
 * it writes a `differentiation_plan` first (one line per ad on how it's
 * distinct), then the ads. The model holds every headline and opening in
 * view as it writes, so it can actually guarantee no two collide.
 *
 * Shares all the slop/voice/tone/length scaffolding with buildAdPrompt via
 * its exported helpers so single-ad regeneration and cohort generation feed
 * the model identical framing.
 */

import { frameworkForAngle, headlineStrategyGuidance, angleStrategyGuidance } from "./frameworks.js";
import {
  GLOBAL_SLOP_BLOCKLIST,
  ANTI_SLOP_PHRASES,
  ANTI_FABRICATION_RULE,
  VOICE_ANCHOR_PRIORITY,
  DEFAULT_TONE,
  creativeBrandContext,
  renderVoiceAnchors,
  renderFrameworkSlots,
  renderHookMoves,
  renderLengthGuidance,
  renderFewShot,
  renderGaps,
} from "./buildAdPrompt.js";

/**
 * @param {object} args
 * @param {object} args.ctx       creative-phase context (built once)
 * @param {object[]} args.angles  proposed.angles
 * @param {{ad_index:number, angle_label:string}[]} args.targets  one per ad to produce, in cohort order
 */
export function buildCohortPrompt({ ctx, angles, targets }) {
  const business = ctx.business || {};
  const brand = ctx.brand || {};
  const product = ctx.product || null;

  const anglesByLabel = new Map((angles || []).map((a) => [a.label, a]));
  const adIndexesByLabel = groupAdIndexes(targets);

  const brandContext = creativeBrandContext(ctx);
  const voiceAnchorBlock = renderVoiceAnchors(ctx.voice_anchors || []);
  const gapBlock = renderGaps(ctx.gaps || []);
  const slopBlocklist = [...GLOBAL_SLOP_BLOCKLIST, ...(brand.words_to_avoid || [])].join(", ");

  // One worked example, category-contrasted against the brand's industry.
  const exampleFramework = frameworkForAngle((angles || [])[0] || {});
  const fewShot = renderFewShot(exampleFramework, business.industry);

  // Distinct frameworks across the cohort — render each slot list once.
  const frameworkBlock = renderFrameworksUsed(angles || []);
  const angleBriefs = (angles || [])
    .map((a) => renderAngleBrief(a, adIndexesByLabel.get(a.label) || []))
    .join("\n\n");
  const targetList = (targets || [])
    .map((t) => {
      const fw = frameworkForAngle(anglesByLabel.get(t.angle_label) || {});
      return `- ad_index ${t.ad_index} → angle "${t.angle_label}" (framework ${fw.id})`;
    })
    .join("\n");

  return [
    `Generate copy for an ENTIRE cohort of ${targets.length} Meta ads in one pass. Produce a single JSON object matching the schema: differentiation_plan first, then the ads array.`,
    "",
    "## The whole cohort must be mutually distinct — this is non-negotiable",
    "You are writing the complete set of ads at once. The point of a test cohort is that each ad attacks a DIFFERENT hypothesis. If two ads look alike, an ad slot is wasted and the test teaches nothing.",
    "Across the WHOLE set (every angle, every ad), no two ads may share:",
    "- the same headline, or two headlines that lead with the same number, claim, or phrasing",
    "- the same opening line (the first slot's first sentence)",
    "- the same hook, primary appeal, or rhetorical move",
    "Two ads inside the SAME angle must still differ in their specific proof, their opening, and their emotional beat. Each angle has a locked angle_strategy and headline_strategy — those are your distinctiveness map. Honor them.",
    "",
    "## How to think (write differentiation_plan FIRST, before any ad copy)",
    "1. For each ad_index in the target list, decide its distinct headline angle and its distinct opening hook.",
    "2. Scan that plan: if any two ads would collide on headline, opening, or appeal, change one now.",
    "3. Write that plan into differentiation_plan — one line per ad_index.",
    "4. THEN write each ad to deliver on its line in the plan, following its angle's framework + strategies.",
    "",
    "## Body frameworks used (fill primary_text_breakdown with these slots, in order)",
    frameworkBlock,
    "",
    renderHookMoves(exampleFramework),
    "Emit each ad's body as primary_text_breakdown: one entry per slot for that ad's framework, in order. Each entry has { slot, text, source }. The schema-required primary_text must equal the breakdown's text values joined by single spaces.",
    "",
    "## Angles in this cohort",
    angleBriefs,
    "",
    "## Targets — produce EXACTLY these ads, no more, no fewer",
    "Tag every ad with its ad_index and angle_label so it maps to the right slot:",
    targetList,
    "",
    fewShot,
    "",
    "## Voice anchor priority",
    VOICE_ANCHOR_PRIORITY,
    "",
    voiceAnchorBlock,
    "",
    "## Brand context",
    brandContext || "(no brand context available)",
    product
      ? `\n## Product — write ONLY about this. Every line of every ad must be about this exact product, not the category in general.\nName: ${product.title}${
          product.description
            ? `\nWhat it is: ${product.description}`
            : "\n(No description on file. Anchor on the product name + voice anchors + brand context. Do NOT invent specific features, materials, or use cases this product may not have.)"
        }`
      : null,
    "",
    DEFAULT_TONE,
    "",
    ...renderLengthGuidance(),
    "",
    "## Hard rules (apply to every ad)",
    `- DO NOT use these words/punctuation: ${slopBlocklist}`,
    `- DO NOT use these patterns (they sound deep but say nothing):`,
    ...ANTI_SLOP_PHRASES.map((p) => `    • ${p}`),
    `- Every specific claim (number, time, percentage, material, named feature) must be traceable to a voice anchor or brand fact. Set the slot's "source" to "review:<id>" / "brand_fact:<key>" / "product:<field>". Never fabricate.`,
    ANTI_FABRICATION_RULE,
    `- CTA: pick from the Meta enum. Match awareness level: SHOP_NOW/ORDER_NOW for product-aware+, LEARN_MORE/SEE_MORE for problem-aware, SIGN_UP for lead/list.`,
    `- Forbidden headlines: hollow benefit claims like "Premium quality" or "Best in class".`,
    gapBlock,
    "",
    "Write now. differentiation_plan FIRST, then the ads array — exactly one ad per target.",
  ].filter(Boolean).join("\n");
}

function groupAdIndexes(targets) {
  const map = new Map();
  for (const t of targets || []) {
    if (!map.has(t.angle_label)) map.set(t.angle_label, []);
    map.get(t.angle_label).push(t.ad_index);
  }
  return map;
}

function renderFrameworksUsed(angles) {
  const seen = new Map();
  for (const a of angles) {
    const fw = frameworkForAngle(a);
    if (!seen.has(fw.id)) seen.set(fw.id, fw);
  }
  return Array.from(seen.values())
    .map((fw) => `### ${fw.id} — ${fw.name}\n${renderFrameworkSlots(fw)}`)
    .join("\n\n");
}

function renderAngleBrief(angle, adIndexes) {
  const fw = frameworkForAngle(angle);
  const lines = [
    `### Angle: "${angle.label}"   → ads: ${adIndexes.join(", ") || "(none)"}`,
  ];
  if (angle.angle_strategy) {
    lines.push(`- Angle strategy (the buyer motivation this angle attacks): ${angle.angle_strategy} — ${angleStrategyGuidance(angle.angle_strategy)}`);
    lines.push(`  Every slot serves this lever. The HOOK leads with its tension; the PAYOFF promises its result; PROOF backs that result; the ASK closes on it.`);
  }
  if (angle.headline_strategy) {
    lines.push(`- Headline strategy (locked at angle time — use it): ${angle.headline_strategy} — ${headlineStrategyGuidance(angle.headline_strategy)}`);
  }
  lines.push(`- Body framework: ${fw.id} (${fw.name})`);
  if (angle.awareness_level) lines.push(`- Awareness level: ${angle.awareness_level}`);
  if (angle.rationale) lines.push(`- Rationale: ${angle.rationale}`);
  return lines.join("\n");
}

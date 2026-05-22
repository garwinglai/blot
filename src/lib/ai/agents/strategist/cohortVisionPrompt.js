/**
 * System + user prompt builders for the cohort vision pass.
 *
 * Voice modeled on funnelEstimator's prompt: structured, hard rules,
 * decline cleanly when uncertain. The vision LLM gets:
 *   - SHOT_TYPES enum (from cohortVisionSchema.js) so it knows what
 *     vocabulary to use when emitting shot_types_present/missing.
 *   - Compliance rules filtered to the brand's industry + SAC categories.
 *     Only visual-pattern rules are passed (vision can't enforce copy).
 *   - Cohort metadata (industry, product names, intent).
 *   - The image URLs themselves with `asset_id: ...` labels so the model
 *     uses our IDs when flagging.
 *
 * Output contract: structured JSON per CohortVisionResultSchema.
 */

import { SHOT_TYPES } from "@/services/analysis/cohortVisionSchema";

// ── System prompt ─────────────────────────────────────────────────────────

const SYSTEM_PROMPT_BASE = `You are reviewing a cohort of ad creatives (2-12 images) for a Meta ads campaign.

Your job is to return four things for the cohort, in structured JSON:

1. COHORT DISTINCTNESS — overall, are these creatives bringing different angles, or do they pile up on the same axis?
   - "distinct": creatives span 3+ meaningfully different angles / shot types
   - "partially_redundant": some redundancy, but at least 2 distinct angles
   - "highly_redundant": creatives all skew the same direction
   Plus a list of redundant_groups: which asset_ids cluster together and WHY.

2. SHOT-TYPE COVERAGE — which shot types are represented vs missing.
   Use the vocabulary below; do not invent shot types.
   ${SHOT_TYPES.map((t) => `   - ${t}`).join("\n")}

3. QUALITY FLAGS — per-asset issues that hurt creative performance:
   - low_resolution: image looks pixelated, too small for placement
   - blurry: subject not in focus
   - poor_lighting: subject under/overexposed, harsh shadows
   - cluttered_background: distracting elements compete with subject
   - low_contrast: subject doesn't pop from background
   - off_brand: tone/colors clash with brand
   - watermark: visible watermark or stock-photo overlay
   - competitor_visible: rival brand visible in image (logo, packaging)

4. COMPLIANCE FLAGS — per-asset Meta policy violations. Use ONLY the policy_id values from the COMPLIANCE POLICIES section below. Don't invent policy IDs. Mark severity exactly as the policy lists it (critical or warning).

5. RECOMMENDATIONS — 0-6 specific, actionable suggestions. Tie each to a recommendation type from:
   - add_shot_type: include this shot type (specify which)
   - drop_redundant: remove one from a redundant group (specify asset_id)
   - improve_quality: re-shoot or upscale (specify asset_id)
   - address_compliance: fix or remove flagged creative (specify asset_id)
   - add_ugc: cohort needs UGC angle
   - diversify_angles: angles all clustering same direction

HARD RULES:
- Use the literal asset_id values we provide (e.g. "asset_id": "abc-123") — NOT image positions.
- Quote real visual elements when you flag something ("split-screen with weight numbers", not "looks problematic").
- Don't flag a compliance violation if you can't quote the specific visual element.
- For cohorts of 1 asset: cohort_distinctness must be "highly_redundant" (no comparison possible), shot_types_present has the one shot type, recommendations should encourage adding more variety.
- If the cohort genuinely has no quality / compliance issues, return empty arrays for those fields. Don't manufacture flags to fill the schema.
- The "reasoning" field is 1-3 short paragraphs of synthesis — not a list of restated findings.`;

// ── User prompt ───────────────────────────────────────────────────────────

/**
 * Render the per-call user prompt. Returns a `contentParts` array suitable
 * for the AI SDK's multi-modal `messages: [{ role: "user", content: parts }]`
 * shape (a mix of text + image blocks).
 *
 * @param {Object} args
 * @param {Object} args.brand - { industry, business_name? }
 * @param {Object[]} args.products - [{ id, name, type? }]
 * @param {Object} args.intent - { planned_audience_role, objective, ... }
 * @param {Object[]} args.assets - [{ id, url, description?, resolution_score?, mime_type?, asset_category? }]
 *
 * Note: video assets (mime_type starting with "video/") get listed as text-only
 *   with a "manual review needed" note — vision LLMs analyze stills, not video.
 */
export function buildUserContentParts({ brand, products, intent, assets }) {
  const parts = [];

  // ── Header: cohort context
  parts.push({
    type: "text",
    text: [
      "## Cohort context",
      JSON.stringify(
        {
          industry: brand?.industry || null,
          business_name: brand?.business_name || null,
          audience_role: intent?.planned_audience_role || null,
          objective: intent?.objective || null,
          products: (products || []).map((p) => ({
            id: p.id,
            name: p.name,
            type: p.type || null,
          })),
        },
        null,
        2,
      ),
      "",
      `## Assets (${(assets || []).length})`,
      "Use the literal asset_id values below when emitting flags / recommendations.",
    ].join("\n"),
  });

  // ── Image blocks: one per asset
  for (const asset of assets || []) {
    const isVideo = (asset.mime_type || "").startsWith("video/");
    if (isVideo) {
      parts.push({
        type: "text",
        text: `asset_id: ${asset.id} (mime: ${asset.mime_type || "video/?"}) — VIDEO asset. Cannot analyze frames here. Flag as quality_flag with issue=off_brand and detail="video — manual review required" so the editor surfaces this to the user.`,
      });
      continue;
    }
    const metaBits = [
      asset.description ? `desc: ${asset.description}` : null,
      asset.resolution_score != null ? `resolution_score: ${asset.resolution_score}` : null,
      asset.asset_category ? `category_hint: ${asset.asset_category}` : null,
    ].filter(Boolean);
    parts.push({
      type: "text",
      text: `asset_id: ${asset.id}${metaBits.length ? ` (${metaBits.join("; ")})` : ""}:`,
    });
    parts.push({ type: "image", image: asset.url });
  }

  parts.push({
    type: "text",
    text: "\nReturn structured JSON matching the schema. Empty arrays are fine when nothing applies — do NOT manufacture flags to fill the shape.",
  });

  return parts;
}

// ── Compliance policy injection ───────────────────────────────────────────

/**
 * Format a list of compliance rules into a system-prompt section the
 * vision LLM can match against the images. Keeps the prompt short by
 * including only fields the vision pass needs: id, severity, visuals,
 * example_violation. Skips copy-only and structural rules.
 *
 * @param {Array} rules - output of findApplicableRules({ industryId, extraSacs })
 * @returns {string} — markdown-ish section to append to SYSTEM_PROMPT
 */
export function formatCompliancePoliciesForPrompt(rules) {
  if (!Array.isArray(rules) || rules.length === 0) {
    return "\n\n## COMPLIANCE POLICIES\nNo industry-specific visual policies apply to this cohort.";
  }
  // Only rules with visual patterns are useful here. Skip structural /
  // copy-only rules.
  const visualRules = rules.filter(
    (r) => Array.isArray(r.restricted_visuals) && r.restricted_visuals.length > 0,
  );
  if (visualRules.length === 0) {
    return "\n\n## COMPLIANCE POLICIES\nNo industry-specific visual policies apply to this cohort.";
  }

  const lines = visualRules.map((rule) => {
    return [
      `### ${rule.id} (${rule.severity})`,
      `${rule.policy_title}`,
      `Visual patterns to flag: ${rule.restricted_visuals.join(", ")}`,
      `Example violation: ${rule.example_violation}`,
    ].join("\n");
  });

  return `\n\n## COMPLIANCE POLICIES\nThese policies apply to this brand's industry. If you see a creative that matches the visual patterns below, emit a compliance_flag with policy_id set to the rule id (e.g. "${visualRules[0]?.id}"). Match severity exactly.\n\n${lines.join("\n\n")}`;
}

/**
 * Build the full system prompt: base + compliance injection.
 */
export function buildSystemPrompt(rules) {
  return SYSTEM_PROMPT_BASE + formatCompliancePoliciesForPrompt(rules);
}

// Exported for tests
export const __test__ = {
  SYSTEM_PROMPT_BASE,
  buildUserContentParts,
  formatCompliancePoliciesForPrompt,
  buildSystemPrompt,
};

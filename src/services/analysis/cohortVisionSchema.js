/**
 * Zod schema for the cohort vision pass output.
 *
 * One call analyzes 2-12 image assets and returns structured findings
 * across four axes: distinctness, quality, compliance, and gaps.
 *
 * The vision LLM is told to use the literal `asset_id` we pass in the
 * user prompt — so all `asset_ids` in flags + redundant_groups should
 * resolve to caller-known IDs. Post-validation can drop rows referencing
 * unknown IDs to be defensive against hallucination.
 */

import { z } from "zod";

// ── Shared enums ─────────────────────────────────────────────────────────

export const COHORT_DISTINCTNESS = ["distinct", "partially_redundant", "highly_redundant"];

// Shot-type taxonomy. Stable across analyses so the creative editor can
// map findings to UI chips/badges. Keep this list in sync with the prompt.
export const SHOT_TYPES = [
  "studio",       // clean background, isolated product
  "lifestyle",    // product in real-world setting
  "ugc",          // user-generated / phone-shot style
  "detail",       // macro / close-up of product feature
  "context",      // product on a surface (desk, kitchen, etc.) not in use
  "flat_lay",     // top-down styled composition
  "editorial",    // magazine-style professional photoshoot
  "review",       // testimonial / customer-quoted creative
  "comparison",   // before/after, side-by-side
  "founder",      // founder-on-camera or origin story shot
  "packaging",    // box / unboxing
  "graphic_text", // typography-heavy, minimal imagery
];

// Compliance flag severity mirrors compliancePolicy.js
const COMPLIANCE_SEVERITY = ["critical", "warning"];

// Recommendation taxonomy. Keeps the editor's UI mapping predictable.
const RECOMMENDATION_TYPES = [
  "add_shot_type",         // add a missing shot type
  "drop_redundant",        // drop one from a redundant group
  "improve_quality",       // re-shoot or upscale a low-quality asset
  "address_compliance",    // fix or remove a flagged creative
  "add_ugc",               // dedicated nudge — UGC has unique angle leverage
  "diversify_angles",      // angles all skewing the same direction
];

// ── Schema ───────────────────────────────────────────────────────────────

const RedundantGroupSchema = z.object({
  asset_ids: z.array(z.string()).min(2).max(20),
  reason: z.string().min(3).max(500).describe(
    "WHY these assets are redundant (e.g. 'all studio shots of the same product from the same angle')",
  ),
});

const QualityFlagSchema = z.object({
  asset_id: z.string(),
  issue: z.enum([
    "low_resolution",
    "blurry",
    "poor_lighting",
    "cluttered_background",
    "low_contrast",
    "off_brand",
    "watermark",
    "competitor_visible",
  ]),
  detail: z.string().min(3).max(500),
});

const ComplianceFlagSchema = z.object({
  asset_id: z.string(),
  policy_id: z.string().describe(
    "ID from playbooks/compliancePolicy.js (e.g. 'weight_loss_before_after_comparison')",
  ),
  severity: z.enum(COMPLIANCE_SEVERITY),
  detail: z.string().min(3).max(500).describe(
    "Specific visual element that triggers the policy (e.g. 'split-screen image with weight numbers on each side')",
  ),
});

const RecommendationSchema = z.object({
  type: z.enum(RECOMMENDATION_TYPES),
  detail: z.string().min(3).max(500),
  // Optional asset_id when the recommendation targets a specific asset
  // (e.g. drop_redundant — which asset, improve_quality — which asset).
  asset_id: z.string().nullable().optional(),
});

export const CohortVisionResultSchema = z.object({
  cohort_distinctness: z.enum(COHORT_DISTINCTNESS),
  redundant_groups: z.array(RedundantGroupSchema).max(20).default([]),
  shot_types_present: z.array(z.enum(SHOT_TYPES)).default([]),
  shot_types_missing: z.array(z.enum(SHOT_TYPES)).default([]),
  quality_flags: z.array(QualityFlagSchema).max(50).default([]),
  compliance_flags: z.array(ComplianceFlagSchema).max(50).default([]),
  recommendations: z.array(RecommendationSchema).max(20).default([]),
  reasoning: z.string().max(4000).describe(
    "1-3 paragraph synthesis: what the cohort looks like, where the angles concentrate, what's missing",
  ),
});

// Exported for tests
export const __schemas__ = {
  RedundantGroupSchema,
  QualityFlagSchema,
  ComplianceFlagSchema,
  RecommendationSchema,
};

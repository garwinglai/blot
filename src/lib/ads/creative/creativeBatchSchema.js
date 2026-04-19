/**
 * Zod schemas for Phase 2 Creative & Strategy Engine.
 * Used by generateObject for structured creative generation.
 */

import { z } from "zod";

/** Single creative option (hook, headline, primary text, or CTA) */
export const creativeOptionSchema = z.object({
  text: z.string().min(1).max(500),
  rationale: z.string().optional().describe("Why this option fits the brand/angle"),
});

/** Coerce string (LLM sometimes returns JSON string) to array. */
function coerceToArray(schema) {
  return z.preprocess((val) => {
    if (Array.isArray(val)) return val;
    if (typeof val === "string") {
      try {
        const parsed = JSON.parse(val);
        return Array.isArray(parsed) ? parsed : val;
      } catch {
        return val;
      }
    }
    return val;
  }, schema);
}

/** Awareness level for creative (Phase C — Schwartz). */
const awarenessSchema = z.enum([
  "unaware", "problem_aware", "solution_aware", "product_aware", "most_aware",
]).optional();

/** Creative archetype keys (Phase C). */
const creativeTypeSchema = z.array(z.string()).optional();

/** Full creative batch output from generateObject */
export const creativeBatchOutputSchema = z.object({
  angle_id: z.string().describe("Selected angle key e.g. benefit, promo, social_proof"),
  awareness_level: awarenessSchema.describe("Schwartz awareness: unaware → most_aware"),
  creative_types: creativeTypeSchema.describe("Archetypes e.g. ugc, testimonial, demo"),
  persona_inferred: z.string().optional().describe("Brief inferred persona from draft context"),
  // Upper bounds must match or exceed the highest counts in getCreativeMixByTier
  // (playbooks/campaignStrategyPlaybooks.js). tier_3 asks for 6 hooks and 8
  // headlines; keeping a small headroom so the AI doesn't fail validation on
  // a one-off overshoot.
  hooks: coerceToArray(z.array(creativeOptionSchema).min(2).max(8)).describe("Attention-grabbing hooks"),
  headlines: coerceToArray(z.array(creativeOptionSchema).min(2).max(10)).describe("Meta ad headlines"),
  primary_text: coerceToArray(z.array(creativeOptionSchema).min(1).max(6)).describe("Primary ad body copy options"),
  ctas: coerceToArray(z.array(creativeOptionSchema).min(1).max(6)).describe("Call-to-action options, apply 5-part CTA when possible"),
  creative_direction_notes: z.string().optional().describe("High-level direction for visual execution"),
  brand_tone_score: z.number().min(0).max(1).optional().describe("0-1 alignment with brand voice"),
});

/** Summary shape for approval card (subset of full batch) */
export function toCreativeBatchSummary(batch) {
  if (!batch) return null;
  return {
    angle_id: batch.angle_id,
    awareness_level: batch.awareness_level,
    creative_types: batch.creative_types,
    persona_inferred: batch.persona_inferred,
    hooks: batch.hooks?.map((h) => h.text) || [],
    headlines: batch.headlines?.map((h) => h.text) || [],
    primary_text: batch.primary_text?.map((p) => p.text) || [],
    ctas: batch.ctas?.map((c) => c.text) || [],
    creative_direction_notes: batch.creative_direction_notes,
    brand_tone_score: batch.brand_tone_score,
  };
}

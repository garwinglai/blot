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

/** Full creative batch output from generateObject */
export const creativeBatchOutputSchema = z.object({
  angle_id: z.string().describe("Selected angle key e.g. benefit, promo, social_proof"),
  persona_inferred: z.string().optional().describe("Brief inferred persona from draft context"),
  hooks: z.array(creativeOptionSchema).min(2).max(6).describe("Attention-grabbing hooks"),
  headlines: z.array(creativeOptionSchema).min(2).max(6).describe("Meta ad headlines"),
  primary_text: z.array(creativeOptionSchema).min(1).max(4).describe("Primary ad body copy options"),
  ctas: z.array(creativeOptionSchema).min(1).max(5).describe("Call-to-action options"),
  creative_direction_notes: z.string().optional().describe("High-level direction for visual execution"),
  brand_tone_score: z.number().min(0).max(1).optional().describe("0-1 alignment with brand voice"),
});

/** Summary shape for approval card (subset of full batch) */
export function toCreativeBatchSummary(batch) {
  if (!batch) return null;
  return {
    angle_id: batch.angle_id,
    persona_inferred: batch.persona_inferred,
    hooks: batch.hooks?.map((h) => h.text) || [],
    headlines: batch.headlines?.map((h) => h.text) || [],
    primary_text: batch.primary_text?.map((p) => p.text) || [],
    ctas: batch.ctas?.map((c) => c.text) || [],
    creative_direction_notes: batch.creative_direction_notes,
    brand_tone_score: batch.brand_tone_score,
  };
}

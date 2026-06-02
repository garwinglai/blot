/**
 * The strategist's structured-output contract (BLOT-GENERIC-STRATEGIST-PLAN.md A3).
 *
 * The LLM strategist outputs a STRATEGY CHOICE only — objective, conversion
 * event, structure approach, audience approach, qualitative angle directions,
 * and plain-language rationale. It has NO numeric slot: there is no field here
 * for a budget, CPA, ROAS, percentage, or any metric. Those are computed
 * deterministically by the math layer + the per-objective builders AFTER the
 * choice is made (P1 step 3). Grounding-by-construction: a number can't be
 * hallucinated into a field that doesn't exist.
 *
 * `.strict()` is load-bearing — it rejects ANY extra key, so the LLM can't
 * smuggle a numeric field in alongside the legitimate ones.
 *
 * Objective + conversion_event reuse the existing enums (kept aligned with the
 * push.js translator + the per-objective builders) so a chosen pair routes
 * straight into routeObjective.
 */
import { z } from "zod";
import { OBJECTIVES, OPTIMIZATION_EVENTS } from "../llmPlanGenerator/schema";

/** How the campaign is split. Budgets/counts are NOT here — code derives them. */
export const STRUCTURE_APPROACHES = z.enum([
  "prospecting_only",
  "prospecting_plus_retention",
]);

/** Audience strategy. The specific IDs/sizes are resolved by the builder, not here. */
export const AUDIENCE_APPROACHES = z.enum([
  "broad_advantage_plus",
  "lookalike_seeded",
  "interest_based",
  "retargeting",
]);

export const StrategyChoiceSchema = z
  .object({
    objective: OBJECTIVES,
    conversion_event: OPTIMIZATION_EVENTS,
    structure_approach: STRUCTURE_APPROACHES,
    audience_approach: AUDIENCE_APPROACHES,
    // Cosmetic one-liner (LLM call-site #1). Plain language, no numbers.
    bet: z.string().min(1).max(280),
    // Qualitative creative angles to test. The COUNT that actually runs is
    // budget-derived by computeCreativeCapacity — not chosen here. No metrics.
    angle_directions: z
      .array(
        z.object({
          name: z.string().min(1).max(80),
          hypothesis: z.string().min(1).max(280),
        }).strict(),
      )
      .min(1)
      .max(8),
    // Plain-language "what we're intentionally NOT doing". No numbers.
    restraint_reasons: z
      .array(
        z.object({
          not_doing: z.string().min(1).max(120),
          reason: z.string().min(1).max(280),
        }).strict(),
      )
      .default([]),
  })
  .strict();

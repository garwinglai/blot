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

export const StrategyChoiceSchema = z
  .object({
    objective: OBJECTIVES,
    conversion_event: OPTIMIZATION_EVENTS,
    structure_approach: STRUCTURE_APPROACHES,
    // NOTE: there is intentionally no `audience_approach` field. Targeting is
    // deterministically broad + Advantage+ (the 2024+ default — interest stacking
    // is a deliberate non-pattern here), and the prospecting/retention split is
    // already carried by `structure_approach`. A field the builders don't read is
    // reasoning theater, so it was removed rather than left decorative.
    // How the budget is CONTROLLED (not how much — the dollars are computed
    // downstream, so this stays qualitative and the numeric-free invariant
    // holds). CBO (campaign budget optimization) lets Meta shift spend to
    // whichever ad set is working — the consolidated default. ABO (ad-set
    // budget) fixes each ad set's spend — choose it to GUARANTEE a split holds,
    // e.g. so a retention ad set keeps its share instead of Meta starving it and
    // pouring everything into prospecting. With one ad set the two are identical.
    // Defaults to CBO (settled best practice) when omitted — a grounded default
    // the strategist can override, not a lock.
    budget_control: z.enum(["cbo", "abo"]).default("cbo"),
    // How aggressive the target cost-per-sale is — a QUALITATIVE posture (no
    // number, so the numeric-free invariant holds). Code maps it to the
    // contribution buffer (see cpaPosture.js): scale_volume pays closer to
    // break-even to win volume; protect_margin reserves more; balanced is the
    // established default. Enum values MUST match CPA_POSTURES in cpaPosture.js.
    cpa_target_posture: z.enum(["scale_volume", "balanced", "protect_margin"]).default("balanced"),
    // The strategic bet in plain language, no numbers. Limit sized to real
    // model output: a tight one-to-two-sentence rationale runs ~300-450 chars,
    // and capping below that truncates good reasoning (the smoke test showed a
    // strong 330-char bet rejected at 280). Generous enough for quality, still
    // bounded against runaway prose.
    bet: z.string().min(1).max(600),
    // Qualitative creative angles to test. The COUNT that actually runs is
    // budget-derived by computeCreativeCapacity — not chosen here. No metrics.
    angle_directions: z
      .array(
        z.object({
          name: z.string().min(1).max(80),
          hypothesis: z.string().min(1).max(500),
        }).strict(),
      )
      .min(1)
      .max(8),
    // Plain-language "what we're intentionally NOT doing". No numbers.
    restraint_reasons: z
      .array(
        z.object({
          not_doing: z.string().min(1).max(160),
          reason: z.string().min(1).max(500),
        }).strict(),
      )
      .default([]),
    // Honor-but-advise: set ONLY when the user EXPLICITLY asked for an objective
    // and you honored it but would otherwise have recommended a different one for
    // this business. Carries the plain-language tradeoff (e.g. "You asked for
    // Traffic; for a product at this price Sales usually returns more, but here's
    // the Traffic plan you wanted."). Null/omitted when there's no explicit ask
    // or no conflict. Surfaced as an info-level note, never a block. No numbers.
    // Cap sized to real output: a good two-part advisory (tradeoff + what to do
    // instead) runs ~600-750 chars live — capping at 500 truncated a strong one,
    // the same lesson `bet` learned. Generous for quality, still bounded.
    objective_advisory: z.string().max(900).nullish(),
  })
  .strict();

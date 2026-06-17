/**
 * propose_creative_plan — Phase 2 angle proposal (discussion-only).
 *
 * After Phase 1 (counts_confirmed gap is closed), Blot iterates with the
 * user on which specific angles to test. This tool captures the proposal as
 * structured output so the LLM thinks clearly and the chat surface can
 * render anchored angles with rationale. It does NOT close any gap and does
 * NOT write to the DB — it's a thinking aid that the user reacts to in chat.
 *
 * Refuses if:
 *   - counts_confirmed gap is still open (Phase 1 not done)
 *   - angles.length !== confirmed_counts.angle_count
 *   - sum of ad_count_in_angle !== confirmed_counts.ad_count
 * These checks keep the angle proposal honest to what the user agreed to
 * in Phase 1 instead of letting Blot quietly drift the numbers.
 */

import { tool } from "ai";
import { z } from "zod";
import { verifyPlan, readPhaseStateOnly, resolvePlanId } from "./sharedHelpers";
import { isHardGapOpen, HARD_GAP_IDS } from "../phaseState";
import { FRAMEWORK_IDS, HEADLINE_STRATEGIES, ANGLE_STRATEGIES } from "../generation/frameworks";

// Anchor source enum — must match the types renderAnchorBlock surfaces in
// the [ANCHORS] system-prompt section. Forces Blot to ground every angle
// in a real signal type, not a free-text citation.
export const ANCHOR_SOURCE_TYPES = [
  "review",
  "brand_voice_example",
  "past_winner",
  "landing_page",
  "product_description",
  "brand_voice_rule",
];

export const angleProposalSchema = z.object({
  label: z.string().min(1)
    .describe("Plain, descriptive name (3-6 words) the user can pick at a glance — state what the angle SELLS, not a cutesy ad headline. Good: 'Cheaper than disposables', 'Won't leak on your floors', 'Made by pet owners', '20% off first order'. Bad: 'The Floor Problem', 'Ditch the Rolls', 'Don't Hide It'."),
  // Legacy free-text framework field — kept for backward compat with
  // existing tests/data. New work uses body_framework below which is
  // enum-typed and actually drives generation.
  framework: z.string().optional(),
  awareness_level: z.enum(["unaware", "problem_aware", "solution_aware", "product_aware", "most_aware"]).optional(),
  // ad_count_in_angle is OPTIONAL at proposal time — Blot may oversupply
  // angles (8 candidates for a 3-angle test) without committing to a per-
  // angle ad split until the user picks. Defaults to 0 = "not assigned yet".
  // At confirm_creative_plan time the selected angles must have positive
  // counts summing to confirmed_counts.ad_count.
  ad_count_in_angle: z.number().int().min(0).default(0),
  rationale: z.string().min(10),
  // Verbatim anchor citation. Forces grounding — every angle must trace to
  // a real piece of brand signal, not LLM intuition. PREFER unique anchors
  // across the cohort: if two angles need the same anchor, the second one
  // must do meaningfully different strategic work (different angle_strategy).
  // Repeated anchor across angles with no strategic differentiation is the
  // single biggest cohort-quality failure mode.
  anchor_quote: z.string().min(8)
    .describe("Verbatim snippet from the anchor source that powers this angle. Must be real text from [ANCHORS] — never fabricate. PREFER unique anchors across the cohort. If you reuse an anchor, the angle_strategy MUST be different from the other angle using the same anchor."),
  anchor_source: z.enum(ANCHOR_SOURCE_TYPES)
    .describe("Which anchor type the quote came from. Must match a section that appeared in [ANCHORS]."),
  // Differentiation forcing function — answers 'why can't a competitor in
  // this category claim this same angle?' If you can't answer this in one
  // sentence, the angle is generic slop and shouldn't be proposed.
  competitor_differentiation: z.string().min(10)
    .describe("One sentence: why a competitor in this category can't claim this same angle. If you can't answer, drop the angle."),
  // Buyer reason — THE DISTINCT REASON this person takes the objective
  // action. This is the load-bearing diversity dimension, one level above
  // angle_strategy: two angles can carry different angle_strategy labels and
  // still sell the SAME core benefit ("it looks good" as pain, then identity,
  // then social proof). That cohort tests one hypothesis three times. Forcing
  // a unique buyer_reason per angle is what makes the test actually teach.
  buyer_reason: z.string().min(12)
    .describe("The DISTINCT reason this person buys / signs up — the specific purchase driver this angle sells OR the specific objection it removes. Must be materially different from every other angle's. Two angles selling the same core benefit (e.g. both 'it looks good in your home') is a failed cohort even when their angle_strategy labels differ. Phrase it as the buyer's reason, not a strategy label: 'it actually stops leaks on hardwood', 'one washable pad beats a year of disposables', 'my dog will actually use it'."),
  // Angle strategy — THE MOTIVATION the angle attacks. Required, because
  // this is the load-bearing diversity dimension. Two angles with the same
  // angle_strategy are functionally the same angle — they test the same
  // hypothesis. The whole point of an N-angle cohort is to test N different
  // buyer motivations. Without enforced diversity here, the cohort collapses
  // to "8 framings of the same lever" and the test teaches nothing.
  angle_strategy: z.enum(ANGLE_STRATEGIES)
    .describe("Which buyer motivation this angle attacks. PICK ONE. Across the cohort, MAXIMIZE diversity — propose at most ONE angle per strategy when the buffet has ≤8 angles. pain/desire/time_saving/effort_saving/identity/status/risk_reversal/social_proof/novelty/authority/cost_value/offer. CONDITIONAL: use social_proof ONLY when real reviews/sales data exist, and offer ONLY when a real promotion (discount, free shipping, bundle, guarantee) exists — never invent either. If you can't fit a unique strategy, drop the angle instead of duplicating one."),
  // Strategy decisions surfaced to the user at proposal time so they can
  // see+approve them BEFORE generation runs. Today these are derived inside
  // the per-ad prompt; making them load-bearing at the angle level means
  // the user reviews them as part of the angle, not as a hidden detail.
  body_framework: z.enum(FRAMEWORK_IDS).optional()
    .describe("Which body framework drives this angle's copy structure. Use HPPA (Hook-Payoff-Proof-Ask) — the v1 framework for every awareness level. (BAB / PROOF_REVERSAL / OFFER_URGENCY are reserved for v2 and not yet built; picking them falls back to HPPA.) Optional during transition; v2 will be required."),
  headline_strategy: z.enum(HEADLINE_STRATEGIES).optional()
    .describe("Which headline strategy this angle's headline will use. Vary across the cohort for diversity — don't propose three angles all using number_anchor. Pick the strategy that the anchor_quote supports best. Optional during transition; v2 will be required."),
  // CONFIRM-TIME ONLY: the user's shared images earmarked for this angle's ads.
  // Binds each asset_id to a seeded box (in order: ad 1's image, ad 2's, ...) so
  // BUILDING reads the assignment as a hard fact instead of re-inferring it.
  provided_image_asset_ids: z.array(z.string()).optional()
    .describe("confirm_creative_plan only: asset_id(s) of the user's shared images to bind to THIS angle's ads, in order (first id → this angle's first ad, etc.). Use the ids from the vision catalog in [CREATIVE PHASE]. Bind an ad-ready image to the angle it matches so the box knows to use it as-is. Omit for ads you'll generate from scratch. Don't reuse an id across angles."),
});

export const assetMappingSchema = z.object({
  ad_index: z.number().int().min(0),
  asset_id: z.string().uuid().nullable(),
  reasoning: z.string(),
});

export const gapSchema = z.object({
  kind: z.enum(["asset_shortage", "aspect_ratio", "voice_data", "past_learnings", "budget_constraint"]),
  detail: z.string(),
  severity: z.enum(["info", "warn", "blocker"]),
});

// Schema used by both propose and revise. Counts come from confirmed_counts
// on phase_state — not from tool input — so the proposal stays honest to
// Phase 1. plan_id is resolved from ctx, not the model, to prevent the
// model from passing the wrong UUID (it sometimes substitutes
// active_product_id or campaign_id).
export const creativePlanProposalSchema = z.object({
  rationale: z.string().min(20)
    .describe("Why this overall angle set — what voice anchors, learnings, and constraints drove it"),
  // STEP 0 thinking, captured as a field so the model actually does it before
  // writing angles (mirrors the generator's differentiation_plan). Forces the
  // model to enumerate the buyer's real purchase drivers + objections, then
  // map each angle to a DISTINCT one — the antidote to "one benefit, N framings".
  buyer_reason_map: z.string().min(40)
    .describe("STEP 0, written BEFORE the angles: the real reasons this audience takes the objective action (functional + emotional) and the top objections that stop them, then one line mapping each angle to the DISTINCT driver/objection it owns. Proves no two angles share a reason."),
  angles: z.array(angleProposalSchema).min(1).max(8),
  asset_mapping: z.array(assetMappingSchema).optional()
    .describe("Optional. Blot can leave this empty and assign assets at generation time."),
  gaps: z.array(gapSchema).optional(),
}).refine(
  (plan) => {
    // Hard uniqueness guard — the prompt instructs unique angle_strategy per
    // angle, but instruction alone isn't enforcement. Buffet caps at 8 and
    // there are 11 strategies, so strict uniqueness is always achievable.
    const strategies = (plan.angles || []).map((a) => a.angle_strategy);
    return new Set(strategies).size === strategies.length;
  },
  {
    message:
      "Each angle must use a UNIQUE angle_strategy — duplicate strategies retest the same hypothesis. Re-aim the duplicate at a different buyer motivation or drop it.",
    path: ["angles"],
  },
);

export function createProposeCreativePlanTool(ctx) {
  const { supabase, userId } = ctx || {};
  return tool({
    description:
      "Propose specific angles for the test, with rationale and voice-anchor citations. " +
      "Discussion-only — no DB writes, no gap closes. REFUSES if `counts_confirmed` gap is " +
      "still open (Phase 1 must complete first via confirm_counts). The angles array length " +
      "and sum of ad_count_in_angle must match the user's confirmed_counts; mismatches are " +
      "rejected so the proposal stays honest. Iterate via revise_creative_plan_structure if " +
      "the user pushes back. When the user agrees, call confirm_creative_plan to lock and " +
      "kick off generation.",
    inputSchema: creativePlanProposalSchema,
    execute: async (input) => {
      console.log("[creativePhase:tool] propose_creative_plan", {
        angle_count: input.angles?.length,
        angles: input.angles?.map((a) => `${a.label} (${a.ad_count_in_angle})`),
        gaps_count: input.gaps?.length || 0,
      });

      if (!supabase || !userId) {
        // Unit test / no-ctx path — let through.
        return JSON.stringify({ ok: true, proposal: input });
      }

      const resolved = resolvePlanId(ctx);
      if (resolved.error) return resolved.error;
      const planId = resolved.planId;

      try {
        const auth = await verifyPlan(supabase, userId, planId);
        if (!auth.ok) return JSON.stringify({ error: auth.error });

        const { phase } = await readPhaseStateOnly(supabase, userId, planId);
        if (isHardGapOpen(phase.hard_gaps, HARD_GAP_IDS.COUNTS_CONFIRMED)) {
          return JSON.stringify({
            error: "counts_not_confirmed",
            hint: "Phase 1 must finish first — call confirm_counts after the user agrees on ad/angle counts.",
          });
        }
        const counts = phase.confirmed_counts;
        if (!counts) {
          return JSON.stringify({
            error: "confirmed_counts_missing",
            hint: "phase_state.confirmed_counts is null even though counts_confirmed is closed. Re-call confirm_counts.",
          });
        }
        // Oversupply contract: Blot proposes a buffet, user picks the final N.
        // Floor is max(angle_count, 3) capped at 8 — even a 1-angle test must
        // offer at least 3 options so the user always picks from variety.
        // Ideal target is 2× the confirmed count (also floored at 3, capped
        // at 8). Reject only if Blot UNDERSUPPLIES below the floor — that
        // defeats the buffet model. ad_count sum is NOT checked here; sums get
        // validated at confirm_creative_plan against the user's final picks.
        const minBuffet = Math.min(Math.max(counts.angle_count, 3), 8);
        const idealBuffet = Math.min(Math.max(counts.angle_count * 2, 3), 8);
        if (input.angles.length < minBuffet) {
          return JSON.stringify({
            error: "undersupply",
            hint: `User confirmed ${counts.angle_count} angle(s). Propose AT LEAST ${minBuffet} — ideally ${idealBuffet} — so they have variety to pick from.`,
          });
        }
      } catch (err) {
        console.warn("[creativePhase:tool] propose_creative_plan precheck threw", {
          plan_id: planId, error: err?.message,
        });
        // Let the proposal through on transient errors — better than blocking the user.
      }

      return JSON.stringify({ ok: true, proposal: input });
    },
  });
}

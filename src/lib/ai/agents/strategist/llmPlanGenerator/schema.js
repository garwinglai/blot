/**
 * Zod schema for the LLM plan articulator's structured output.
 *
 * This is the contract: the LLM must produce a plan in this shape, validated
 * by Zod at parse time. Any deviation triggers a parse error that feeds back
 * into the retry loop.
 *
 * Design principles:
 *   - LLM articulates Blot's recommendation; it doesn't invent strategy from
 *     scratch. Most fields mirror what's already in decision_context.
 *   - The `computed` block (break_even, target_cpa, projected_cpa) is
 *     LLM-write-forbidden — those values come from the math layer, not LLM
 *     reasoning. Surfacing them in the schema lets the LLM REFERENCE them
 *     accurately in articulation but it cannot override.
 *   - hypothesis_bet and restraint_reasons are cosmetic copy fields with a
 *     hard regex guard against numeric leak (LLMs love to invent CPAs).
 */

import { z } from "zod";

// Allowed enum values — keep these aligned with downstream push.js translator
export const DELIVERY_TYPES = z.enum([
  "ADVANTAGE_PLUS_SHOPPING",          // ASC; requires catalog
  "MANUAL_CBO_ADVANTAGE_AUDIENCE",    // Sales + Adv+ Audience, CBO
  "MANUAL_ABO_ADVANTAGE_AUDIENCE",    // Sales + Adv+ Audience, ABO
  "MANUAL_CBO_PLAIN",                 // Sales, no Adv+ Audience (regulated industries)
  "MANUAL_ABO_PLAIN",
]);

export const OPTIMIZATION_EVENTS = z.enum([
  "PURCHASE",
  "INITIATE_CHECKOUT",
  "ADD_TO_CART",
  "VIEW_CONTENT",
  "LEAD",
]);

export const OBJECTIVES = z.enum([
  "OUTCOME_SALES",
  "OUTCOME_LEADS",
  "OUTCOME_TRAFFIC",
  "OUTCOME_AWARENESS",
  "OUTCOME_ENGAGEMENT",
]);

export const AUDIENCE_ROLES = z.enum(["cold", "lookalike", "retention", "retargeting"]);

export const BIDS = z.enum(["LOWEST_COST_WITHOUT_CAP", "LOWEST_COST_WITH_BID_CAP", "COST_CAP", "BID_CAP"]);

const TargetingSchema = z.object({
  geo: z.object({
    countries: z.array(z.string().length(2)).min(1).describe("ISO-2 country codes"),
    regions: z.array(z.string()).optional(),
  }),
  age: z.object({ min: z.number().int().min(13).max(65), max: z.number().int().min(13).max(65) }).optional(),
  advantage_audience: z.boolean().describe("Set true to enable Meta's Advantage+ Audience expansion at the ad set level. Default true for non-regulated SALES."),
  custom_audiences: z.array(z.object({
    audience_id: z.string().describe("Meta audience id (UUID-like). Must exist in user's account."),
    type: z.enum(["customer_list", "lookalike", "retargeting_pixel"]),
  })).default([]),
  excluded_custom_audiences: z.array(z.object({
    audience_id: z.string().describe("Meta audience id to exclude. Use this to skip past customers in cold prospecting."),
    reason: z.string().max(120),
  })).default([]),
  interests: z.array(z.object({ id: z.string(), name: z.string() })).optional(),
});

const CreativeBriefSchema = z.object({
  angle_themes: z.array(z.string().max(80)).min(1).max(8).describe("Short labels for the creative angles to test. e.g. 'pristine_powder_lifestyle', 'expert_athlete_endorsement'."),
  ad_count: z.number().int().min(1).max(50).describe("Number of ad variants to generate for this ad set."),
  format_preference: z.enum(["single_image", "video", "mixed", "dco"]).describe("Default 'mixed' for ecom DTC."),
  primary_cta: z.enum(["SHOP_NOW", "LEARN_MORE", "SIGN_UP", "GET_OFFER", "BOOK_TRAVEL", "DOWNLOAD"]),
  messaging_constraints: z.array(z.string().max(160)).default([]).describe("Brand-voice or compliance constraints. Reference brand_kit.words_to_avoid when relevant."),
});

const KillRulesSchema = z.object({
  ad_level: z.object({
    spend_multiplier_no_conversion: z.number().min(1).max(10).describe("Pause an ad after spending this × target_cpa with zero conversions."),
    action: z.enum(["pause", "kill"]),
  }),
  ad_set_level: z.object({
    cpa_over_target_for_days: z.number().int().min(1).max(30).describe("Pause an ad set after this many consecutive days of CPA over the threshold."),
    multiplier: z.number().min(1).max(5).describe("CPA threshold = target_cpa × multiplier."),
    action: z.enum(["pause", "kill"]),
  }),
});

const AdSetSchema = z.object({
  name: z.string().min(1).max(120),
  audience_role: AUDIENCE_ROLES,
  targeting: TargetingSchema,
  optimization_event: OPTIMIZATION_EVENTS,
  billing_event: z.enum(["IMPRESSIONS", "LINK_CLICKS"]).default("IMPRESSIONS"),
  bid_strategy: BIDS.default("LOWEST_COST_WITHOUT_CAP"),
  bid_amount_cents: z.number().int().positive().optional().describe("Required when bid_strategy is COST_CAP or BID_CAP."),
  budget_split_pct: z.number().min(0).max(100).describe("Share of campaign budget this ad set gets. Single ad set = 100."),
  budget_cents: z.number().int().positive().describe("Daily budget in cents (or share of lifetime). Must clear learning floor."),
  start_time: z.string().optional().describe("ISO-8601 datetime."),
  end_time: z.string().optional(),
  creative_brief: CreativeBriefSchema,
  kill_rules: KillRulesSchema,
  refresh_cadence_days: z.number().int().min(7).max(60).describe("Days between scheduled creative refreshes."),
});

const CampaignSchema = z.object({
  purpose: z.enum(["combined", "prospecting", "retention", "retargeting"]),
  campaign_role: z.enum(["combined", "prospecting", "retention", "retargeting"]),
  objective: OBJECTIVES,
  delivery_type: DELIVERY_TYPES,
  catalog_id: z.string().nullable().describe("Required when delivery_type is ADVANTAGE_PLUS_SHOPPING; null otherwise."),
  budget_level: z.enum(["campaign", "adset"]).describe("CBO = campaign-level budget; ABO = ad-set-level."),
  budget_cents: z.number().int().positive(),
  budget_period: z.enum(["daily", "lifetime"]),
  budget_pct_of_plan: z.number().min(0).max(100),
  special_ad_categories: z.array(z.string()).default([]),
  ad_sets: z.array(AdSetSchema).min(1).max(5),
});

const DecisionLogEntrySchema = z.object({
  key: z.string().max(60).describe("e.g. 'delivery_type_choice', 'optimization_event_choice', 'ad_set_count'."),
  choice: z.string().max(120),
  considered: z.array(z.string().max(80)).default([]),
  // 800 chars accommodates citing 2-3 decision_context fields with reasoning
  // — the system prompt explicitly asks for these citations, so the prior
  // 400 cap was incompatible with the ask and caused Zod to reject otherwise
  // valid plans (fell back to minimal-safe-fallback → "Got it" responses).
  reason: z.string().max(800).describe("Cite specific decision_context fields when applicable. Aim for 2-4 sentences."),
});

const RestraintReasonSchema = z.object({
  not_doing: z.string().max(120),
  reason: z.string().max(800),
});

/**
 * The full plan output schema. Validated by Zod at LLM-call time.
 *
 * `computed` is excluded from LLM-writable fields — populated by the
 * orchestrator AFTER the LLM call from decision_context.recommendation
 * + math primitives.
 */
export const PlanOutputSchema = z.object({
  campaigns: z.array(CampaignSchema).min(1).max(3),

  // Cosmetic copy — regex-checked for numeric leak in the orchestrator.
  // 320 char cap on hypothesis_bet — the previous 200 was tight enough that
  // a single descriptive sentence (the prompt asks for one) routinely tipped
  // over. 320 still enforces "one sentence" without rejecting nuance.
  hypothesis_bet: z.string().max(320).describe("One sentence stating the strategic bet of this plan. NO numbers (no $, %, CPA, ROAS) — those go in computed/expected_outcome."),
  restraint_reasons: z.array(RestraintReasonSchema).max(8).default([]),

  // Decision audit — LLM cites which decision_context fields drove which choice
  decision_log: z.array(DecisionLogEntrySchema).min(1).max(10),
});

/**
 * Numeric-leak regex applied to hypothesis_bet + restraint_reasons text.
 * Catches LLMs sneaking concrete numbers into cosmetic copy where they'd
 * conflict with the computed block.
 */
export const NUMERIC_LEAK_PATTERN = /\$\s?\d|\d\s?%|\d+\s?(cpa|roas|cpc|cpm|atc|cvr|ctr)/i;

export function detectNumericLeak(text) {
  if (!text || typeof text !== "string") return false;
  return NUMERIC_LEAK_PATTERN.test(text);
}

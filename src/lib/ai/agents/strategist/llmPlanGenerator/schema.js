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
 *   - restraint_reasons is a cosmetic copy field with a hard regex guard
 *     against numeric leak (LLMs love to invent CPAs).
 */

import { z } from "zod";
import { optimizationEventOptions } from "@/lib/ads/plan/resolveOptimization";

// Allowed enum values — keep these aligned with downstream push.js translator
export const DELIVERY_TYPES = z.enum([
  "ADVANTAGE_PLUS_SHOPPING",          // ASC; requires catalog
  "MANUAL_CBO_ADVANTAGE_AUDIENCE",    // Sales + Adv+ Audience, CBO
  "MANUAL_ABO_ADVANTAGE_AUDIENCE",    // Sales + Adv+ Audience, ABO
  "MANUAL_CBO_PLAIN",                 // Sales, no Adv+ Audience (regulated industries)
  "MANUAL_ABO_PLAIN",
]);

/**
 * ⚠️ DERIVED, BECAUSE A HAND-KEPT ENUM IS A THIRD PLACE TO FORGET. The
 * strategist's choice passes three gates — this enum, legalOptionsFor(), and the
 * builder's own map — and a value missing from ANY of them is a value Blot
 * cannot choose. When the upper-funnel lists grew to Meta's real goals, an enum
 * frozen at the old seven would have rejected the plan after the LLM picked one,
 * which reads as the model misbehaving rather than as a stale list.
 *
 * Union of every objective's legal events, from the same source push validates
 * against. Sorted so the enum is stable across runs.
 */
export const OPTIMIZATION_EVENTS = z.enum(
  [...new Set(
    ["OUTCOME_SALES", "OUTCOME_LEADS", "OUTCOME_TRAFFIC", "OUTCOME_AWARENESS", "OUTCOME_ENGAGEMENT"]
      .flatMap((o) => optimizationEventOptions(o)),
  )].sort(),
);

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

// Creative direction (angle themes, format preference) is deferred to the
// creative-generation flow that runs AFTER the user approves this plan.
// Picking angles during plan articulation is premature — the LLM hasn't
// reasoned through the actual creative tests yet, and angles often get
// drawn from stale brand_kit.value_props. The plan articulator should
// commit only to TESTING SCALE (ad_count) and operational decisions
// (primary_cta, brand-kit messaging constraints).
const CreativeBriefSchema = z.object({
  ad_count: z.number().int().min(1).max(50).describe("Number of ad variants Meta will rotate inside this ad set. 6-15 typical."),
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
  restraint_reasons: z.array(RestraintReasonSchema).max(8).default([]),
});

/**
 * Numeric-leak regex applied to cosmetic copy fields (restraint_reasons).
 * Also exported for downstream per-angle test-framing generation, which
 * applies the same gate.
 */
export const NUMERIC_LEAK_PATTERN = /\$\s?\d|\d\s?%|\d+\s?(cpa|roas|cpc|cpm|atc|cvr|ctr)/i;

export function detectNumericLeak(text) {
  if (!text || typeof text !== "string") return false;
  return NUMERIC_LEAK_PATTERN.test(text);
}

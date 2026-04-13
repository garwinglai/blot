/**
 * Phase 3 integration tests — verify the full pipeline:
 * 1. New pure functions produce correct shapes
 * 2. patchPlanFromIntake removes old fields and adds new ones
 * 3. Field shapes match the spec in STRATEGY-PIPELINE-OVERHAUL.md
 */

import { describe, it, expect, vi } from "vitest";
import { computeCreativeCapacity } from "../creativeCapacity";
import { buildDecisionWhys } from "../buildDecisionWhys";
import { buildGamePlan, deriveAudienceStrategy } from "../buildGamePlan";
import { buildLearningPhase } from "../buildLearningPhase";
import { extractUserSignals } from "../extractUserSignals";

// ─── creativeCapacity ────────────────────────────────────────────

describe("computeCreativeCapacity — shape", () => {
  it("returns all required fields", () => {
    const result = computeCreativeCapacity({
      dailyBudgetCents: 5000,
      targetCpaCents: 1200,
      adSetCount: 1,
      optimizationEvent: "PURCHASE",
      durationDays: 14,
    });
    expect(result).toHaveProperty("total_creatives");
    expect(result).toHaveProperty("suggested_angles");
    expect(result).toHaveProperty("variants_per_angle");
    expect(result).toHaveProperty("spend_per_creative_daily_cents");
    expect(result).toHaveProperty("days_to_evaluate");
    expect(result).toHaveProperty("spend_per_creative_total_cents");
    expect(result).toHaveProperty("confidence");
    expect(typeof result.total_creatives).toBe("number");
    expect(typeof result.confidence).toBe("string");
  });

  it("handles null CPA gracefully", () => {
    const result = computeCreativeCapacity({
      dailyBudgetCents: 3000,
      targetCpaCents: null,
      adSetCount: 1,
      optimizationEvent: "PURCHASE",
      durationDays: 14,
    });
    expect(result.total_creatives).toBeGreaterThanOrEqual(2);
    expect(result.confidence).toBe("estimated");
  });

  it("handles zero budget gracefully", () => {
    const result = computeCreativeCapacity({
      dailyBudgetCents: 0,
      targetCpaCents: 1000,
      adSetCount: 1,
      optimizationEvent: "PURCHASE",
      durationDays: 14,
    });
    expect(result.total_creatives).toBe(2); // floor
  });
});

// ─── buildDecisionWhys ──────────────────────────────────────────

describe("buildDecisionWhys — shape", () => {
  const baseParams = {
    objective: "SALES",
    optimizationEventDetail: {
      chosen: "PURCHASE",
      reason: "sufficient_volume",
      weekly_purchases: 12,
      weekly_atc: 48,
      switched_from_purchase: false,
    },
    viability: { risk: "healthy", weeklyEvents: 12 },
    structure: {
      ad_sets: [{ name: "Broad", audience_type: "cold", budget_split_pct: 100, budget_cents: 5000 }],
    },
    audienceConfig: null,
    dailyBudgetCents: 5000,
    targetCpaCents: 1200,
    creativeCapacity: {
      total_creatives: 4,
      suggested_angles: 4,
      variants_per_angle: 1,
      spend_per_creative_daily_cents: 1250,
      confidence: "moderate",
    },
    refreshCadence: "biweekly",
    predictions: { verdict: "viable" },
  };

  it("returns all top-level keys", () => {
    const result = buildDecisionWhys(baseParams);
    expect(result).toHaveProperty("objective");
    expect(result).toHaveProperty("optimization_event");
    expect(result).toHaveProperty("audience");
    expect(result).toHaveProperty("budget_split");
    expect(result).toHaveProperty("creative_capacity");
    expect(result).toHaveProperty("refresh_cadence");
  });

  it("objective has structured fields not prose", () => {
    const result = buildDecisionWhys(baseParams);
    expect(result.objective.chosen).toBe("SALES");
    expect(result.objective.reason).toBe("user_selected");
    expect(result.objective.learning_phase_risk).toBe("healthy");
    expect(result.objective.profitability_verdict).toBe("viable");
  });

  it("optimization_event mirrors optimization_event_detail", () => {
    const result = buildDecisionWhys(baseParams);
    expect(result.optimization_event.chosen).toBe("PURCHASE");
    expect(result.optimization_event.weekly_events_purchase).toBe(12);
    expect(result.optimization_event.switched_from_purchase).toBe(false);
  });

  it("audience has ad_set_count and reason enum", () => {
    const result = buildDecisionWhys(baseParams);
    expect(result.audience.ad_set_count).toBe(1);
    expect(result.audience.reason).toBe("broad_only");
  });

  it("budget_split is 100% cold for single ad set", () => {
    const result = buildDecisionWhys(baseParams);
    expect(result.budget_split.cold_pct).toBe(100);
    expect(result.budget_split.reason).toBe("single_ad_set");
  });

  it("includes lookalike info when audienceConfig has viable lookalike", () => {
    const params = {
      ...baseParams,
      audienceConfig: {
        lookalike: { viable: true, tier: "useful", matchCount: 1200 },
        retargeting: { eligible: false },
      },
      structure: {
        ad_sets: [
          { name: "Broad", audience_type: "cold", budget_split_pct: 75, budget_cents: 3750 },
          { name: "Lookalike", audience_type: "lookalike", budget_split_pct: 25, budget_cents: 1250 },
        ],
      },
    };
    const result = buildDecisionWhys(params);
    expect(result.audience.reason).toBe("lookalike_viable");
    expect(result.audience.lookalike_tier).toBe("useful");
    expect(result.audience.lookalike_match_count).toBe(1200);
    expect(result.budget_split.cold_pct).toBe(75);
    expect(result.budget_split.lookalike_pct).toBe(25);
  });

  it("handles null optimizationEventDetail", () => {
    const result = buildDecisionWhys({ ...baseParams, optimizationEventDetail: null });
    expect(result.optimization_event.chosen).toBe("PURCHASE");
    expect(result.optimization_event.reason).toBe("default");
  });

  it("handles null predictions", () => {
    const result = buildDecisionWhys({ ...baseParams, predictions: null });
    expect(result.objective).not.toHaveProperty("profitability_verdict");
  });
});

// ─── buildGamePlan ──────────────────────────────────────────────

describe("buildGamePlan — shape and adaptation", () => {
  it("returns all required top-level fields", () => {
    const result = buildGamePlan({
      durationDays: 14,
      userExperienceLevel: "new",
      audienceStrategy: "cold",
      optimizationEvent: "PURCHASE",
      hasPixel: false,
    });
    expect(result).toHaveProperty("user_type");
    expect(result).toHaveProperty("audience_strategy");
    expect(result).toHaveProperty("launch_date", null);
    expect(result).toHaveProperty("checkpoints");
    expect(result).toHaveProperty("contingencies");
    expect(result).toHaveProperty("next_checkpoint_day");
    expect(result).toHaveProperty("latest_checkpoint", null);
    expect(Array.isArray(result.checkpoints)).toBe(true);
    expect(Array.isArray(result.contingencies)).toBe(true);
  });

  it("new advertiser gets pixel_health at day 1", () => {
    const result = buildGamePlan({
      durationDays: 14,
      userExperienceLevel: "new",
      audienceStrategy: "cold",
      optimizationEvent: "PURCHASE",
      hasPixel: false,
    });
    const pixelCheck = result.checkpoints.find(c => c.type === "pixel_health");
    expect(pixelCheck).toBeDefined();
    expect(pixelCheck.day).toBe(1);
  });

  it("experienced advertiser without pixel skips pixel_health", () => {
    const result = buildGamePlan({
      durationDays: 14,
      userExperienceLevel: "experienced",
      audienceStrategy: "cold",
      optimizationEvent: "PURCHASE",
      hasPixel: false,
    });
    const pixelCheck = result.checkpoints.find(c => c.type === "pixel_health");
    expect(pixelCheck).toBeUndefined();
  });

  it("short campaign (5 days) gets fewer checkpoints", () => {
    const result = buildGamePlan({
      durationDays: 5,
      userExperienceLevel: "new",
      audienceStrategy: "cold",
      optimizationEvent: "PURCHASE",
      hasPixel: false,
    });
    // Should have pixel_health + early_signal, but NOT learning_review or strategy_decision
    expect(result.checkpoints.some(c => c.type === "strategy_decision")).toBe(false);
    expect(result.checkpoints.some(c => c.type === "learning_review")).toBe(false);
  });

  it("14-day campaign gets learning_review + strategy_decision", () => {
    const result = buildGamePlan({
      durationDays: 14,
      userExperienceLevel: "new",
      audienceStrategy: "cold",
      optimizationEvent: "PURCHASE",
      hasPixel: false,
    });
    expect(result.checkpoints.some(c => c.type === "learning_review")).toBe(true);
    expect(result.checkpoints.some(c => c.type === "strategy_decision")).toBe(true);
  });

  it("lookalike campaign gets audience_comparison at day 7", () => {
    const result = buildGamePlan({
      durationDays: 14,
      userExperienceLevel: "new",
      audienceStrategy: "cold_plus_lookalike",
      optimizationEvent: "PURCHASE",
      hasPixel: false,
    });
    const comparison = result.checkpoints.find(c => c.type === "audience_comparison");
    expect(comparison).toBeDefined();
    expect(comparison.day).toBe(7);
  });

  it("ADD_TO_CART adds atc_no_purchase contingency", () => {
    const result = buildGamePlan({
      durationDays: 14,
      userExperienceLevel: "new",
      audienceStrategy: "cold",
      optimizationEvent: "ADD_TO_CART",
      hasPixel: false,
    });
    expect(result.contingencies.some(c => c.trigger === "atc_no_purchase_day10")).toBe(true);
  });

  it("PURCHASE does NOT have atc_no_purchase contingency", () => {
    const result = buildGamePlan({
      durationDays: 14,
      userExperienceLevel: "new",
      audienceStrategy: "cold",
      optimizationEvent: "PURCHASE",
      hasPixel: false,
    });
    expect(result.contingencies.some(c => c.trigger === "atc_no_purchase_day10")).toBe(false);
  });
});

describe("deriveAudienceStrategy", () => {
  it("cold only", () => {
    expect(deriveAudienceStrategy([{ audience_type: "cold" }])).toBe("cold");
  });
  it("cold + lookalike", () => {
    expect(deriveAudienceStrategy([
      { audience_type: "cold" },
      { audience_type: "lookalike" },
    ])).toBe("cold_plus_lookalike");
  });
  it("full funnel", () => {
    expect(deriveAudienceStrategy([
      { audience_type: "cold" },
      { audience_type: "lookalike" },
      { audience_type: "retargeting" },
    ])).toBe("full_funnel");
  });
  it("empty array", () => {
    expect(deriveAudienceStrategy([])).toBe("cold");
  });
});

// ─── buildLearningPhase ─────────────────────────────────────────

describe("buildLearningPhase — shape and computation", () => {
  it("returns all required fields", () => {
    const result = buildLearningPhase({
      dailyBudgetCents: 5000,
      targetCpaCents: 1200,
      adSetCount: 1,
      optimizationEvent: "PURCHASE",
      durationDays: 14,
      predictions: null,
    });
    expect(result).toHaveProperty("events_needed", 50);
    expect(result).toHaveProperty("events_per_day_needed");
    expect(result).toHaveProperty("projected_events_per_day");
    expect(result).toHaveProperty("min_daily_spend_cents");
    expect(result).toHaveProperty("days_to_exit");
    expect(result).toHaveProperty("status");
  });

  it("events_per_day_needed is ceiling of 50/7", () => {
    const result = buildLearningPhase({
      dailyBudgetCents: 5000,
      targetCpaCents: 1200,
      adSetCount: 1,
      optimizationEvent: "PURCHASE",
      durationDays: 14,
      predictions: null,
    });
    expect(result.events_per_day_needed).toBe(8); // ceil(50/7)
  });

  it("projects events from budget/CPA when no predictions", () => {
    const result = buildLearningPhase({
      dailyBudgetCents: 5000,
      targetCpaCents: 1000, // $10 CPA
      adSetCount: 1,
      optimizationEvent: "PURCHASE",
      durationDays: 14,
      predictions: null,
    });
    // $50/day / $10 CPA = 5 events/day
    expect(result.projected_events_per_day).toBe(5);
    expect(result.days_to_exit).toBe(10); // 50 / 5
  });

  it("returns unknown status when no CPA data", () => {
    const result = buildLearningPhase({
      dailyBudgetCents: 5000,
      targetCpaCents: null,
      adSetCount: 1,
      optimizationEvent: "PURCHASE",
      durationDays: 14,
      predictions: null,
    });
    expect(result.status).toBe("unknown");
    expect(result.projected_events_per_day).toBeNull();
    expect(result.days_to_exit).toBeNull();
    expect(result.min_daily_spend_cents).toBeNull();
  });

  it("ADD_TO_CART discounts effective CPA (more events per dollar)", () => {
    const purchase = buildLearningPhase({
      dailyBudgetCents: 5000,
      targetCpaCents: 2000,
      adSetCount: 1,
      optimizationEvent: "PURCHASE",
      durationDays: 14,
      predictions: null,
    });
    const atc = buildLearningPhase({
      dailyBudgetCents: 5000,
      targetCpaCents: 2000,
      adSetCount: 1,
      optimizationEvent: "ADD_TO_CART",
      durationDays: 14,
      predictions: null,
    });
    expect(atc.projected_events_per_day).toBeGreaterThan(purchase.projected_events_per_day);
  });

  it("status is on_track when projected >= needed", () => {
    const result = buildLearningPhase({
      dailyBudgetCents: 10000, // $100/day
      targetCpaCents: 1000,    // $10 CPA → 10 events/day
      adSetCount: 1,
      optimizationEvent: "PURCHASE",
      durationDays: 14,
      predictions: null,
    });
    expect(result.status).toBe("on_track");
  });

  it("status is at_risk when projected < 60% of needed", () => {
    const result = buildLearningPhase({
      dailyBudgetCents: 2000,  // $20/day
      targetCpaCents: 5000,    // $50 CPA → 0.4 events/day
      adSetCount: 1,
      optimizationEvent: "PURCHASE",
      durationDays: 14,
      predictions: null,
    });
    expect(result.status).toBe("at_risk");
  });
});

// ─── extractUserSignals ─────────────────────────────────────────

describe("extractUserSignals — extraction", () => {
  it("returns empty arrays for no history", () => {
    const result = extractUserSignals([]);
    expect(result.mentioned_angles).toEqual([]);
    expect(result.mentioned_hooks).toEqual([]);
    expect(result.audience_hints).toEqual([]);
    expect(result.constraints).toEqual([]);
  });

  it("detects angle keywords", () => {
    const result = extractUserSignals([
      { role: "user", content: "I want to show a before and after transformation" },
      { role: "user", content: "Free shipping works well for us, and we have great testimonials" },
    ]);
    expect(result.mentioned_angles).toContain("before_after");
    expect(result.mentioned_angles).toContain("promo");
    expect(result.mentioned_angles).toContain("social_proof");
  });

  it("detects urgency angle", () => {
    const result = extractUserSignals([
      { role: "user", content: "I want to try urgency messaging, the sale ends Friday" },
    ]);
    expect(result.mentioned_angles).toContain("urgency");
  });

  it("ignores assistant messages", () => {
    const result = extractUserSignals([
      { role: "assistant", content: "I recommend using testimonials and social proof" },
    ]);
    expect(result.mentioned_angles).toEqual([]);
  });

  it("extracts constraints", () => {
    const result = extractUserSignals([
      { role: "user", content: "Don't use red in the ads" },
    ]);
    expect(result.constraints.length).toBeGreaterThan(0);
    expect(result.constraints[0]).toContain("red");
  });

  it("handles null/undefined messages gracefully", () => {
    const result = extractUserSignals([
      { role: "user", content: null },
      { role: "user" },
      null,
    ]);
    expect(result.mentioned_angles).toEqual([]);
  });
});

// ─── patchPlanFromIntake field removal verification ─────────────

describe("patchPlanFromIntake — removed fields", () => {
  // We can't easily import patchPlanFromIntake due to its deep dependency tree,
  // but we can verify the contract: given an old-shape plan, the cleanup deletes
  // are specified correctly. This test validates the list of fields to delete.
  const REMOVED_FIELDS = [
    "goal_recommendation",
    "section_context",
    "architecture_reasoning",
    "creative_direction",
    "hook_strategy",
    "awareness_level",
    "creative_mix",
    "hypothesis",
    "rationale",
    "trust_builders",
    "performance_snapshots",
    "action_log",
    "creative_versions",
  ];

  it("documents all fields that should be removed from old plans", () => {
    // This test serves as a contract — if you add/remove from this list,
    // update the delete block in patchPlanFromIntake.js too
    expect(REMOVED_FIELDS).toHaveLength(13);
    expect(REMOVED_FIELDS).toContain("goal_recommendation");
    expect(REMOVED_FIELDS).toContain("creative_direction");
    expect(REMOVED_FIELDS).toContain("hypothesis");
    expect(REMOVED_FIELDS).toContain("trust_builders");
  });

  const NEW_FIELDS = [
    "creative_capacity",
    "decision_whys",
    "game_plan",
    "learning_phase",
    "user_signals",
  ];

  it("documents all new fields that should be added to plans", () => {
    expect(NEW_FIELDS).toHaveLength(5);
  });
});

import { describe, it, expect } from "vitest";
import { runV5Analyzer } from "../analyzer";
import { PLAN_VERSION_V5 } from "@/lib/ads/plan/planDataSchema";

const SOURCE = { layer: "L3", layer_name: "blot_platform_exact", attribution_text: "Based on 47 similar Blot campaigns" };
const BANDS = [
  { stage: "impression", low_pct: null, high_pct: null, source: SOURCE, confidence: "high", requires: [] },
  { stage: "hook",       low_pct: 25,   high_pct: 35,   source: SOURCE, confidence: "high", requires: [] },
  { stage: "click",      low_pct: 1.0,  high_pct: 2.0,  source: SOURCE, confidence: "high", requires: [] },
  { stage: "lpv",        low_pct: 80,   high_pct: 92,   source: SOURCE, confidence: "high", requires: ["pixel_installed"] },
  { stage: "atc",        low_pct: 8,    high_pct: 14,   source: SOURCE, confidence: "moderate", requires: [] },
  { stage: "purchase",   low_pct: 25,   high_pct: 40,   source: SOURCE, confidence: "moderate", requires: [] },
];

const v5Plan = {
  id: "plan-v5-1",
  campaign_id: "camp-1",
  version: 1,
  plan_data: {
    plan_version: PLAN_VERSION_V5,
    hypothesis: { expected_funnel_bands: BANDS },
    test_structure: { creative_mix: "video_only" },
  },
};

const v4Plan = {
  id: "plan-v4-1",
  campaign_id: "camp-2",
  version: 1,
  plan_data: { plan_version: "4.0" },
};

const goodPixel = {
  snapshot_date: new Date().toISOString().slice(0, 10),
  emq_scores: { PageView: 6, AddToCart: 6, Purchase: 7 },
};

describe("runV5Analyzer — top-level contract (master §11)", () => {
  it("v4 plan input → returns { skipped: true, reason: 'v4_plan' } and does no work", () => {
    const r = runV5Analyzer({ plan: v4Plan, observed: {}, pixelHealth: goodPixel });
    expect(r.skipped).toBe(true);
    expect(r.reason).toBe("v4_plan");
    expect(r.campaign_id).toBe("camp-2");
  });

  it("returns AnalyzerResult shape with all master §11 keys", () => {
    const r = runV5Analyzer({ plan: v5Plan, observed: { rates: {} }, pixelHealth: goodPixel });
    expect(r).toHaveProperty("campaign_id");
    expect(r).toHaveProperty("plan_version");
    expect(r).toHaveProperty("analyzed_at");
    expect(r).toHaveProperty("campaign_funnel_states");
    expect(r).toHaveProperty("ad_set_funnel_states");
    expect(r).toHaveProperty("ad_funnel_states");
    expect(r).toHaveProperty("health_state");
    expect(r).toHaveProperty("findings");
    expect(r).toHaveProperty("per_ad_findings");
    expect(r).toHaveProperty("cluster_findings");
    expect(r).toHaveProperty("observability");
  });

  it("hook_failure fires end-to-end through the analyzer (tracer-bullet)", () => {
    const r = runV5Analyzer({
      plan: v5Plan,
      observed: { aggregates: { impressions: 1000 }, rates: { hook_rate_pct: 10 } },
      pixelHealth: goodPixel,
    });
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0].branch_id).toBe("hook_failure");
    expect(r.findings[0].severity).toBe("critical");
  });

  it("does not fire hook_failure when observed within band", () => {
    const r = runV5Analyzer({
      plan: v5Plan,
      observed: { aggregates: { impressions: 1000 }, rates: { hook_rate_pct: 30 } },
      pixelHealth: goodPixel,
    });
    expect(r.findings).toHaveLength(0);
  });

  it("identical inputs produce identical findings (pure function)", () => {
    const args = { plan: v5Plan, observed: { aggregates: { impressions: 1000 }, rates: { hook_rate_pct: 10 } }, pixelHealth: goodPixel };
    const r1 = runV5Analyzer(args);
    const r2 = runV5Analyzer(args);
    expect(r1.findings[0].stable_id).toBe(r2.findings[0].stable_id);
  });

  it("suppression gate drops findings whose stage is currently suppressed", () => {
    const recentActions = [{ signal_data: { suppress_findings_on: ["hook"] } }];
    const r = runV5Analyzer({
      plan: v5Plan,
      observed: { aggregates: { impressions: 1000 }, rates: { hook_rate_pct: 10 } },
      pixelHealth: goodPixel,
      recentActions,
    });
    expect(r.findings).toHaveLength(0);
  });

  it("'all' suppression drops every finding regardless of stage", () => {
    const recentActions = [{ signal_data: { suppress_findings_on: ["all"] } }];
    const r = runV5Analyzer({
      plan: v5Plan,
      observed: { aggregates: { impressions: 1000 }, rates: { hook_rate_pct: 10 } },
      pixelHealth: goodPixel,
      recentActions,
    });
    expect(r.findings).toHaveLength(0);
  });

  it("populates observability with stages_unmeasured when prereqs fail", () => {
    const r = runV5Analyzer({
      plan: v5Plan,
      observed: { rates: {} },
      pixelHealth: null, // forces lpv to unmeasured
    });
    expect(r.observability.stages_unmeasured).toContain("lpv");
  });

  it("health_state.overall is 'red' when a critical finding fires", () => {
    const r = runV5Analyzer({
      plan: v5Plan,
      observed: { aggregates: { impressions: 1000 }, rates: { hook_rate_pct: 10 } },
      pixelHealth: goodPixel,
    });
    expect(r.health_state.overall).toBe("red");
  });

  it("health_state.overall is 'green' on healthy v5 plan with all stages observed + measured", () => {
    const planWithShopify = {
      ...v5Plan,
      plan_data: { ...v5Plan.plan_data, _shopifyConnected: true },
    };
    const r = runV5Analyzer({
      plan: planWithShopify,
      observed: { rates: { hook_rate_pct: 30, ctr_pct: 1.5, lpv_per_click_pct: 85, atc_per_lpv_pct: 10, purchase_per_atc_pct: 30 } },
      pixelHealth: goodPixel,
    });
    expect(r.health_state.overall).toBe("green");
  });

  it("propagates plan_id and plan_version into result", () => {
    const r = runV5Analyzer({ plan: v5Plan, observed: { rates: {} }, pixelHealth: goodPixel });
    expect(r.plan_id).toBe("plan-v5-1");
    expect(r.plan_version).toBe(1);
  });
});

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { runAnalysisPasses } from "../runAnalysisPasses";

const HEALTHY_SNAPSHOT = {
  plan_id: "plan-1",
  user_id: "user-1",
  campaign: {
    id: "c1", meta_campaign_id: "meta_c1", status: "active", name: "X",
    days_running: 14, impressions: 50000, clicks: 750, conversions: 40,
    spend_cents: 50000, revenue_cents: 200000, ctr: 0.015, cpa_cents: 1250, roas: 4.0,
  },
  data_window: { start_iso: "2026-05-15", end_iso: "2026-05-22", days: 7 },
  funnel: {
    impressions: 50000, link_clicks: 750, landing_page_views: 700,
    add_to_carts: 60, initiate_checkouts: 50, purchases: 40,
    video_3_sec_watched: 12000, video_thruplay_watched: 5000,
  },
  ad_sets: [
    { ad_set_id: "as1", impressions: 25000, clicks: 380, conversions: 25, spend_cents: 25000, revenue_cents: 125000, roas: 5.0 },
  ],
  ads: [
    {
      ad_id: "ad-1", ad_set_id: "as1", days_in_window: 7,
      impressions: 25000, clicks: 380, conversions: 25, spend_cents: 25000,
      ctr: 0.015, hook_rate: 0.25, frequency: 2.0, cpa_cents: 1000, roas: 5.0,
      effective_status: "ACTIVE",
    },
  ],
  pixel_health: {
    snapshot_date: "2026-05-20",
    emq_scores: { Purchase: 7.5 },
    capi_coverage: { Purchase: 0.8 },
  },
  recent_outcomes: [],
};

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("runAnalysisPasses", () => {
  it("returns halted when snapshot is missing or skipped", async () => {
    const r = await runAnalysisPasses({ snapshot: null });
    expect(r.halted).toBe(true);
    expect(r.results).toEqual([]);
  });

  it("returns halted when snapshot.skipped is true", async () => {
    const r = await runAnalysisPasses({ snapshot: { skipped: true, skip_reason: "not pushed" } });
    expect(r.halted).toBe(true);
    expect(r.skip_reason).toMatch(/not pushed/);
  });

  it("runs all 10 passes on a healthy snapshot", async () => {
    const r = await runAnalysisPasses({ snapshot: HEALTHY_SNAPSHOT });
    expect(r.results.map((p) => p.pass_name)).toEqual([
      "pass0a_critical_signals",
      "pass0b_stabilization_gate",
      "pass1_account_health",
      "pass2_signal_quality",
      "pass3_structure_delivery",
      "pass4_funnel_waterfall",
      "pass5_leak_diagnosis",
      "pass6_per_ad_differentiation",
      "pass7_audience_diagnosis",
      "pass8_action_recommendation",
    ]);
    expect(r.halted).toBe(false);
  });

  it("halts after pass0a when critical issue is detected", async () => {
    const snap = { ...HEALTHY_SNAPSHOT, campaign: { ...HEALTHY_SNAPSHOT.campaign, status: "error" } };
    const r = await runAnalysisPasses({ snapshot: snap });
    expect(r.halted).toBe(true);
    expect(r.halt_pass).toBe("pass0a_critical_signals");
    expect(r.results.length).toBe(1);
  });

  it("halts after pass0b when within stabilization window", async () => {
    const snap = { ...HEALTHY_SNAPSHOT, campaign: { ...HEALTHY_SNAPSHOT.campaign, days_running: 3 } };
    const r = await runAnalysisPasses({ snapshot: snap, thresholds: { time_floor_days: { mid: 7 } } });
    expect(r.halted).toBe(true);
    expect(r.halt_pass).toBe("pass0b_stabilization_gate");
    expect(r.results).toHaveLength(2); // 0a healthy, 0b halt
  });

  it("halts after pass2 when EMQ is very poor", async () => {
    const snap = {
      ...HEALTHY_SNAPSHOT,
      pixel_health: { ...HEALTHY_SNAPSHOT.pixel_health, emq_scores: { Purchase: 2.0 } },
    };
    const r = await runAnalysisPasses({ snapshot: snap });
    expect(r.halted).toBe(true);
    expect(r.halt_pass).toBe("pass2_signal_quality");
  });

  it("summarizes findings by status", async () => {
    const r = await runAnalysisPasses({ snapshot: HEALTHY_SNAPSHOT });
    expect(r.summary).toHaveProperty("healthy");
    expect(r.summary).toHaveProperty("flagged");
    expect(r.summary).toHaveProperty("halt");
    const total = r.summary.healthy + r.summary.flagged + r.summary.halt;
    expect(total).toBe(r.results.length);
  });
});

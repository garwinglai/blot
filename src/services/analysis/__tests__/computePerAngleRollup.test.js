import { describe, it, expect } from "vitest";
import { computePerAngleRollup } from "../computePerAngleRollup";

describe("computePerAngleRollup", () => {
  it("returns empty maps on empty input", () => {
    const { byAngle, byHook } = computePerAngleRollup({ funnelRows: [], creativeExperiments: [] });
    expect(byAngle.size).toBe(0);
    expect(byHook.size).toBe(0);
  });

  it("two ads with same angle aggregate to single bucket", () => {
    const funnelRows = [
      { ad_id: "ad_1", impressions: 1000, video_3_sec_watched: 600, purchases: 5 },
      { ad_id: "ad_2", impressions: 500, video_3_sec_watched: 200, purchases: 3 },
    ];
    const creativeExperiments = [
      { id: "exp_1", angle_id: "angle_A", generated_ads: [{ id: "ad_1" }, { id: "ad_2" }] },
    ];
    const { byAngle } = computePerAngleRollup({ funnelRows, creativeExperiments });
    expect(byAngle.size).toBe(1);
    expect(byAngle.get("angle_A").impressions).toBe(1500);
    expect(byAngle.get("angle_A").video_3_sec_watched).toBe(800);
    expect(byAngle.get("angle_A").purchases).toBe(8);
  });

  it("ad with no matching creative_experiment → bucketed under unassigned", () => {
    const funnelRows = [
      { ad_id: "ad_orphan", impressions: 100, purchases: 1 },
    ];
    const creativeExperiments = [];
    const { byAngle } = computePerAngleRollup({ funnelRows, creativeExperiments });
    expect(byAngle.size).toBe(1);
    expect(byAngle.get("unassigned").impressions).toBe(100);
    expect(byAngle.get("unassigned").purchases).toBe(1);
  });

  it("multiple angles bucketed independently", () => {
    const funnelRows = [
      { ad_id: "ad_1", impressions: 100, purchases: 1 },
      { ad_id: "ad_2", impressions: 200, purchases: 2 },
      { ad_id: "ad_3", impressions: 300, purchases: 3 },
    ];
    const creativeExperiments = [
      { id: "exp_a", angle_id: "angle_A", generated_ads: [{ id: "ad_1" }] },
      { id: "exp_b", angle_id: "angle_B", generated_ads: [{ id: "ad_2" }, { id: "ad_3" }] },
    ];
    const { byAngle } = computePerAngleRollup({ funnelRows, creativeExperiments });
    expect(byAngle.size).toBe(2);
    expect(byAngle.get("angle_A").impressions).toBe(100);
    expect(byAngle.get("angle_B").impressions).toBe(500);
  });

  it("all 8 stage metrics sum correctly", () => {
    const funnelRows = [
      {
        ad_id: "ad_1",
        impressions: 100,
        video_3_sec_watched: 80,
        outbound_clicks: 20,
        link_clicks: 22,
        landing_page_views: 18,
        add_to_carts: 5,
        initiate_checkouts: 3,
        purchases: 2,
      },
      {
        ad_id: "ad_2",
        impressions: 50,
        video_3_sec_watched: 40,
        outbound_clicks: 10,
        link_clicks: 11,
        landing_page_views: 9,
        add_to_carts: 2,
        initiate_checkouts: 1,
        purchases: 1,
      },
    ];
    const creativeExperiments = [
      { id: "exp_a", angle_id: "angle_A", generated_ads: [{ id: "ad_1" }, { id: "ad_2" }] },
    ];
    const { byAngle } = computePerAngleRollup({ funnelRows, creativeExperiments });
    const b = byAngle.get("angle_A");
    expect(b.impressions).toBe(150);
    expect(b.video_3_sec_watched).toBe(120);
    expect(b.outbound_clicks).toBe(30);
    expect(b.link_clicks).toBe(33);
    expect(b.landing_page_views).toBe(27);
    expect(b.add_to_carts).toBe(7);
    expect(b.initiate_checkouts).toBe(4);
    expect(b.purchases).toBe(3);
  });

  it("missing metric fields default to 0 (no NaN)", () => {
    const funnelRows = [{ ad_id: "ad_1", impressions: 100 }];
    const creativeExperiments = [
      { id: "exp_a", angle_id: "angle_A", generated_ads: [{ id: "ad_1" }] },
    ];
    const { byAngle } = computePerAngleRollup({ funnelRows, creativeExperiments });
    const b = byAngle.get("angle_A");
    expect(b.video_3_sec_watched).toBe(0);
    expect(b.outbound_clicks).toBe(0);
    expect(b.purchases).toBe(0);
  });

  it("byHook is empty in Phase D (hook bucketing deferred to Phase F)", () => {
    const funnelRows = [{ ad_id: "ad_1", impressions: 100 }];
    const creativeExperiments = [
      { id: "exp_a", angle_id: "angle_A", generated_ads: [{ id: "ad_1" }] },
    ];
    const { byHook } = computePerAngleRollup({ funnelRows, creativeExperiments });
    expect(byHook.size).toBe(0);
  });

  it("creative_experiment with missing angle_id → unassigned bucket", () => {
    const funnelRows = [{ ad_id: "ad_1", impressions: 100 }];
    const creativeExperiments = [
      { id: "exp_a", generated_ads: [{ id: "ad_1" }] }, // no angle_id
    ];
    const { byAngle } = computePerAngleRollup({ funnelRows, creativeExperiments });
    expect(byAngle.get("unassigned").impressions).toBe(100);
  });
});

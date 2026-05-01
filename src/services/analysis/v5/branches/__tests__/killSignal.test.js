import { describe, it, expect } from "vitest";
import { evaluate, branchId } from "../killSignal";

const PLAN = {
  id: "plan-1",
  version: 1,
  plan_data: { hypothesis: { expected_unit_economics: { target_cpa_cents: 2000 } } },
};

const today = new Date().toISOString().split("T")[0];

// "loser" ad has high CPA, low spend share, sustained 5+d, 1000+ imp
const loserAd = { ad_id: "ad-loser", cpa_cents: 5000, impressions: 1500, days_above_cpa_threshold: 6 };
// adRows: loser gets $1, winner gets $99 → loser ~1% spend share
const adRows = [
  { ad_id: "ad-loser", date: today, spend_cents: 100 },
  { ad_id: "ad-winner", date: today, spend_cents: 9900 },
];

describe("killSignal branch — master §10 + §18 (computeSpendShare)", () => {
  it("exports branchId", () => expect(branchId).toBe("kill_signal"));

  it("does NOT fire without target_cpa_cents in plan", () => {
    const r = evaluate({ plan: { id: "p", version: 1, plan_data: {} }, observed: { perAd: [loserAd], adRows } });
    expect(r).toBeNull();
  });

  it("does NOT fire when CPA below 2× target", () => {
    const ad = { ...loserAd, cpa_cents: 3000 }; // 1.5× target
    const r = evaluate({ plan: PLAN, observed: { perAd: [ad], adRows } });
    expect(r).toBeNull();
  });

  it("does NOT fire when spend share ≥ 5%", () => {
    const balanced = [
      { ad_id: "ad-loser", date: today, spend_cents: 5000 },
      { ad_id: "ad-winner", date: today, spend_cents: 5000 },
    ];
    const r = evaluate({ plan: PLAN, observed: { perAd: [loserAd], adRows: balanced } });
    expect(r).toBeNull();
  });

  it("does NOT fire below 1000-impression floor", () => {
    const ad = { ...loserAd, impressions: 500 };
    const r = evaluate({ plan: PLAN, observed: { perAd: [ad], adRows } });
    expect(r).toBeNull();
  });

  it("does NOT fire when days_above_cpa < 5", () => {
    const ad = { ...loserAd, days_above_cpa_threshold: 3 };
    const r = evaluate({ plan: PLAN, observed: { perAd: [ad], adRows } });
    expect(r).toBeNull();
  });

  it("FIRES when all four kill conditions hold", () => {
    const r = evaluate({ plan: PLAN, observed: { perAd: [loserAd], adRows } });
    expect(r).not.toBeNull();
    expect(r.branch_id).toBe("kill_signal");
    expect(r.severity).toBe("warn");
    expect(r.finding.contributing_ads).toEqual(["ad-loser"]);
  });

  it("recommends creative_kill scoped per eligible ad", () => {
    const r = evaluate({ plan: PLAN, observed: { perAd: [loserAd], adRows } });
    expect(r.recommendations).toHaveLength(1);
    expect(r.recommendations[0].action_type).toBe("creative_kill");
    expect(r.recommendations[0].entity_type).toBe("ad");
    expect(r.recommendations[0].entity_id).toBe("ad-loser");
  });
});

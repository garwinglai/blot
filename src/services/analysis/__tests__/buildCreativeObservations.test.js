import { describe, it, expect } from "vitest";
import { buildCreativeObservations } from "../buildCreativeObservations";

// A fair head-to-head read for ad set A (winner urgency), plus a Meta-allocated
// read for B (winner discount got 90% of delivery; luxury was starved).
function cohort() {
  return {
    adSets: [
      {
        adsetId: "A",
        metric: "cpa",
        confidence: "high",
        confidence_reasons: ["significant"],
        meta_allocated: false,
        winner_impression_share: 0.5,
        significance: { method: "chi_square", passed: true, statistic: 40 },
        winners: [{ id: "adWin", cpa_cents: 400, conversions: 150, impressions: 5000, ctr: 2.1, spend_cents: 60000, impression_share: 0.5 }],
        losers: [{ id: "adLose", cpa_cents: 1200, conversions: 50, impressions: 5000, ctr: 1.0, spend_cents: 60000, impression_share: 0.5 }],
        inconclusive: [],
      },
      {
        adsetId: "B",
        metric: "cpa",
        confidence: "moderate", // Meta's pick — trusted enough for the winner, capped at moderate
        confidence_reasons: ["Meta's pick"],
        meta_allocated: true,
        winner_impression_share: 0.9,
        significance: { method: "chi_square", passed: true, statistic: 30 },
        winners: [{ id: "bWin", cpa_cents: 500, conversions: 90, impressions: 9000, ctr: 1.8, spend_cents: 45000, impression_share: 0.9 }],
        losers: [{ id: "bLose", cpa_cents: 1500, conversions: 10, impressions: 1000, ctr: 0.8, spend_cents: 15000, impression_share: 0.1 }],
        inconclusive: [],
      },
    ],
  };
}

const genome = new Map([
  ["adWin", { angle: "urgency", hook: "Only 3 left", headline: "Grab it", cta: "Shop", format: "Image" }],
  ["adLose", { angle: "social_proof", hook: "10k sold", headline: "Loved", cta: "Shop", format: "Image" }],
  ["bWin", { angle: "discount", hook: "20% off", headline: "Save", cta: "Shop", format: "Video" }],
  ["bLose", { angle: "luxury", hook: "Premium", headline: "Elevate", cta: "Shop", format: "Video" }],
]);

describe("buildCreativeObservations", () => {
  it("records an observation per ad set with genome, grade, and confounds", () => {
    const out = buildCreativeObservations(cohort(), genome);
    expect(out.observations).toHaveLength(2);
    const a = out.observations.find((o) => o.adset_id === "A");
    expect(a.winner.ad_id).toBe("adWin");
    expect(a.winner.genome.angle).toBe("urgency");
    expect(a.losers[0].genome.angle).toBe("social_proof");
    expect(a.confidence).toBe("high");
    expect(a.meta_allocated).toBe(false);
  });

  it("winners (incl. Meta's pick) reach winning_angles; starved losers never reach losing_angles", () => {
    const out = buildCreativeObservations(cohort(), genome);
    // A (fair head-to-head) → urgency. B (Meta's pick) → discount still counts as a win.
    expect(out.winning_angles).toEqual(["urgency", "discount"]);
    // social_proof lost a fair test; luxury was only STARVED by Meta → not condemned.
    expect(out.losing_angles).toEqual(["social_proof"]);
    expect(out.losing_angles).not.toContain("luxury");
  });

  it("an angle that both won and lost is not listed as losing", () => {
    const c = cohort();
    // Make B a fair head-to-head whose winner is also 'urgency' → its A-loss stays out.
    c.adSets[1].confidence = "moderate";
    c.adSets[1].meta_allocated = false;
    const g = new Map(genome);
    g.set("bWin", { angle: "urgency" });
    g.set("bLose", { angle: "social_proof" });
    const out = buildCreativeObservations(c, g);
    expect(out.winning_angles).toContain("urgency");
    expect(out.losing_angles).not.toContain("urgency");
  });

  it("imported campaign (empty genome) still records facts, no angles", () => {
    const out = buildCreativeObservations(cohort(), new Map());
    expect(out.observations).toHaveLength(2);
    expect(out.observations[0].winner.genome).toBeNull();
    expect(out.winning_angles).toEqual([]);
    expect(out.losing_angles).toEqual([]);
    expect(out.creative_insights.method).toBe("per_ad_set_winner_v2");
  });

  it("splits head-to-head reads from Meta-allocated reads", () => {
    const out = buildCreativeObservations(cohort(), genome);
    expect(out.creative_insights.ad_set_reads).toBe(2);
    expect(out.creative_insights.head_to_head_reads).toBe(1); // A
    expect(out.creative_insights.meta_allocated_reads).toBe(1); // B
  });

  it("no ad sets → null creative_insights", () => {
    const out = buildCreativeObservations({ adSets: [] }, genome);
    expect(out.creative_insights).toBeNull();
    expect(out.observations).toEqual([]);
  });
});

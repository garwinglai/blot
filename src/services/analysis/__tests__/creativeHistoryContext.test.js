import { describe, it, expect } from "vitest";
import { buildCreativeHistoryContext } from "../creativeHistoryContext";

/**
 * A tiny stand-in for the supabase query builder — enough of the chain to serve
 * one canned result per table.
 */
function fakeSupabase(byTable) {
  return {
    from(table) {
      const result = byTable[table] || { data: [] };
      const chain = {
        select: () => chain,
        eq: () => chain,
        in: () => Promise.resolve(result),
      };
      return chain;
    },
  };
}

// Spend rides in from the caller's LIVE Meta insights — campaign_metrics_daily holds
// campaign-grain rows only (verified against the live database), so it is not a source.
const ADS = [
  { id: "ad_1", name: "Winter promo", status: "ACTIVE", spend_cents: 20000, conversions: 6 },
  { id: "ad_2", name: "Imported ad", status: "ACTIVE", spend_cents: 0, conversions: 0 },
];

describe("buildCreativeHistoryContext", () => {
  it("reports the angle, hook and what the idea cost", async () => {
    const supabase = fakeSupabase({
      // Angle lives in metadata, NOT a top-level column — the `angle` column in
      // 20260210_v2_pipeline_columns.sql never landed on the live database.
      generated_ads: {
        data: [{ meta_ad_id: "ad_1", metadata: { angle: "problem-led", hook: "Still scrubbing pans?", source: "creative_refresh" } }],
      },
    });

    const ctx = await buildCreativeHistoryContext(supabase, "u1", ADS);
    expect(ctx).toContain("angle: problem-led");
    expect(ctx).toContain('hook: "Still scrubbing pans?"');
    expect(ctx).toContain("added mid-flight as a refresh");
    // 20000 cents over 6 conversions
    expect(ctx).toContain("spent $200.00, 6 results at $33.33 each");
  });

  it("reads the plan-build bridge's angle_id, not just a refresh's angle", async () => {
    const supabase = fakeSupabase({
      generated_ads: { data: [{ meta_ad_id: "ad_1", metadata: { source: "cohort_bridge", angle_id: "washable_saves_real_money" } }] },
    });
    const ctx = await buildCreativeHistoryContext(supabase, "u1", [ADS[0]]);
    expect(ctx).toContain("angle: washable_saves_real_money");
  });

  it("flags thin spend so a weak read isn't mistaken for a verdict", async () => {
    const supabase = fakeSupabase({
      generated_ads: { data: [{ meta_ad_id: "ad_1", metadata: { angle: "social proof" } }] },
    });
    const ctx = await buildCreativeHistoryContext(supabase, "u1", [{ ...ADS[0], spend_cents: 400, conversions: 0 }]);
    expect(ctx).toContain("too little spend to judge the idea");
  });

  it("still lists an ad with no genome rather than implying it was never tried", async () => {
    const supabase = fakeSupabase({ generated_ads: { data: [] } });
    const ctx = await buildCreativeHistoryContext(supabase, "u1", ADS);
    expect(ctx).toContain("Imported ad");
    expect(ctx).toContain("angle not recorded");
    expect(ctx).toContain("2 of these ads predate angle tracking");
  });

  it("says nothing when the campaign has no ads", async () => {
    expect(await buildCreativeHistoryContext(fakeSupabase({}), "u1", [])).toBe("");
  });
});

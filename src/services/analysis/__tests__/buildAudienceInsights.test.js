import { describe, it, expect } from "vitest";
import { buildAudienceInsights } from "../writeProductLearnings";

const baseEval = {
  variations: [
    { id: "adset_1", cpa_cents: 2000, conversions: 30, impressions: 20000, ctr: 1.8 },
    { id: "adset_2", cpa_cents: 4000, conversions: 10, impressions: 25000, ctr: 0.9 },
  ],
  winner_entity_id: "adset_1",
  status: "winner_found",
  evaluated_at: "2026-04-15T00:00:00Z",
};

const basePlan = {
  campaigns: [
    {
      ad_sets: [
        { name: "LAL 1%", audience_type: "lookalike", meta_adset_id: "adset_1", targeting: { countries: ["US"] } },
        { name: "Broad US", audience_type: "cold", meta_adset_id: "adset_2", targeting: { countries: ["US"] } },
      ],
    },
  ],
};

describe("buildAudienceInsights", () => {
  it("returns null when adSetEval is missing", () => {
    expect(buildAudienceInsights(null, basePlan)).toBeNull();
  });

  it("returns null when no ad set in plan has meta_adset_id mapping (pre-4C campaign)", () => {
    const unmappedPlan = {
      campaigns: [{ ad_sets: [{ name: "X", audience_type: "cold", meta_adset_id: null }] }],
    };
    expect(buildAudienceInsights(baseEval, unmappedPlan)).toBeNull();
  });

  it("buckets the winner into winning_audiences with audience_type", () => {
    const result = buildAudienceInsights(baseEval, basePlan);
    expect(result.winning_audiences).toHaveLength(1);
    expect(result.winning_audiences[0]).toMatchObject({
      meta_adset_id: "adset_1",
      audience_type: "lookalike",
      cpa_cents: 2000,
      conversions: 30,
    });
  });

  it("buckets non-winners into losing_audiences", () => {
    const result = buildAudienceInsights(baseEval, basePlan);
    expect(result.losing_audiences).toHaveLength(1);
    expect(result.losing_audiences[0]).toMatchObject({
      meta_adset_id: "adset_2",
      audience_type: "cold",
    });
  });

  it("skips variations whose meta_adset_id is not in plan (unknown ad set)", () => {
    const mixedEval = {
      ...baseEval,
      variations: [
        ...baseEval.variations,
        { id: "adset_ghost", cpa_cents: 5000, conversions: 2, impressions: 1000, ctr: 0.5 },
      ],
    };
    const result = buildAudienceInsights(mixedEval, basePlan);
    const allIds = [...result.winning_audiences, ...result.losing_audiences].map((a) => a.meta_adset_id);
    expect(allIds).not.toContain("adset_ghost");
    expect(allIds).toHaveLength(2);
  });

  it("handles string-JSON variations (as they come from DB JSONB)", () => {
    const jsonEval = { ...baseEval, variations: JSON.stringify(baseEval.variations) };
    const result = buildAudienceInsights(jsonEval, basePlan);
    expect(result.winning_audiences).toHaveLength(1);
    expect(result.losing_audiences).toHaveLength(1);
  });

  it("falls back to legacy flat ad_sets when campaigns array is absent", () => {
    const legacyPlan = {
      ad_sets: [
        { name: "LAL", audience_type: "lookalike", meta_adset_id: "adset_1" },
        { name: "Cold", audience_type: "cold", meta_adset_id: "adset_2" },
      ],
    };
    const result = buildAudienceInsights(baseEval, legacyPlan);
    expect(result.winning_audiences[0].audience_type).toBe("lookalike");
  });

  it("returns null when variations array is empty", () => {
    const emptyEval = { ...baseEval, variations: [] };
    expect(buildAudienceInsights(emptyEval, basePlan)).toBeNull();
  });

  it("preserves eval status and evaluated_at metadata", () => {
    const result = buildAudienceInsights(baseEval, basePlan);
    expect(result.eval_status).toBe("winner_found");
    expect(result.evaluated_at).toBe("2026-04-15T00:00:00Z");
  });
});

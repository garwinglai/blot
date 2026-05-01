import { describe, it, expect } from "vitest";
import { evaluate, findingType } from "../qualityRanking";

describe("perAdFindings/qualityRanking — Meta enum-aware", () => {
  it("exports findingType", () => expect(findingType).toBe("quality_ranking"));

  it("returns empty with no perAd", () => {
    expect(evaluate({ observed: { perAd: [] } })).toEqual([]);
  });

  it("does NOT fire on average / above_average", () => {
    const r = evaluate({ observed: { perAd: [
      { ad_id: "a", quality_ranking: "average", engagement_rate_ranking: "above_average", conversion_rate_ranking: "average" },
    ] } });
    expect(r).toEqual([]);
  });

  it("FIRES at info when one axis below_average", () => {
    const r = evaluate({ observed: { perAd: [
      { ad_id: "a", quality_ranking: "below_average_20", engagement_rate_ranking: "average", conversion_rate_ranking: "average" },
    ] } });
    expect(r).toHaveLength(1);
    expect(r[0].severity).toBe("info");
    expect(r[0].ad_id).toBe("a");
  });

  it("FIRES at warn when 2+ axes below_average", () => {
    const r = evaluate({ observed: { perAd: [
      { ad_id: "a", quality_ranking: "below_average", engagement_rate_ranking: "below_average_35", conversion_rate_ranking: "average" },
    ] } });
    expect(r[0].severity).toBe("warn");
    expect(r[0].trigger_rule).toContain("quality=below_average");
    expect(r[0].trigger_rule).toContain("engagement=below_average_35");
  });

  it("recommends creative_rotation scoped to the ad", () => {
    const r = evaluate({ observed: { perAd: [
      { ad_id: "a", quality_ranking: "below_average_10" },
    ] } });
    expect(r[0].recommendation.action_type).toBe("creative_rotation");
    expect(r[0].recommendation.entity_id).toBe("a");
  });
});

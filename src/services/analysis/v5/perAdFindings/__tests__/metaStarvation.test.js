import { describe, it, expect } from "vitest";
import { evaluate, findingType } from "../metaStarvation";

const today = new Date().toISOString().split("T")[0];

const adRowsLoserVsWinner = [
  { ad_id: "loser", date: today, spend_cents: 100 },
  { ad_id: "winner", date: today, spend_cents: 9900 },
];

describe("perAdFindings/metaStarvation — reuses computeSpendShare", () => {
  it("exports findingType", () => expect(findingType).toBe("meta_starvation"));

  it("returns empty when no perAd or no adRows", () => {
    expect(evaluate({ observed: { perAd: [], adRows: adRowsLoserVsWinner } })).toEqual([]);
    expect(evaluate({ observed: { perAd: [{ ad_id: "loser", impressions: 500 }], adRows: [] } })).toEqual([]);
  });

  it("does NOT fire when spend share ≥ 5%", () => {
    const balanced = [
      { ad_id: "loser", date: today, spend_cents: 5000 },
      { ad_id: "winner", date: today, spend_cents: 5000 },
    ];
    expect(evaluate({ observed: { perAd: [{ ad_id: "loser", impressions: 500 }], adRows: balanced } })).toEqual([]);
  });

  it("does NOT fire below 200-impression dampener", () => {
    expect(evaluate({ observed: { perAd: [{ ad_id: "loser", impressions: 50 }], adRows: adRowsLoserVsWinner } })).toEqual([]);
  });

  it("FIRES at info when share < 5% AND impressions ≥ 200", () => {
    const r = evaluate({ observed: { perAd: [{ ad_id: "loser", impressions: 800 }], adRows: adRowsLoserVsWinner } });
    expect(r).toHaveLength(1);
    expect(r[0].finding_type).toBe("meta_starvation");
    expect(r[0].severity).toBe("info");
    expect(r[0].ad_id).toBe("loser");
    expect(r[0].recommendation).toBeNull();
  });
});

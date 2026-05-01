import { describe, it, expect } from "vitest";
import { evaluate, findingType } from "../fatigue";

const PLAN = { plan_data: { test_structure: { is_retargeting: false } } };

describe("perAdFindings/fatigue — reuses creativeFatiguePlaybook", () => {
  it("exports findingType", () => expect(findingType).toBe("fatigue"));

  it("returns empty when no perAd rows", () => {
    expect(evaluate({ plan: PLAN, observed: { perAd: [] } })).toEqual([]);
  });

  it("does NOT fire when frequency low + CTR steady", () => {
    const r = evaluate({ plan: PLAN, observed: { perAd: [{ ad_id: "a", frequency: 1.5, ctr_pct: 1.5, previous_ctr_pct: 1.5 }] } });
    expect(r).toEqual([]);
  });

  it("FIRES at warn when prospecting frequency ≥ 3.0", () => {
    const r = evaluate({ plan: PLAN, observed: { perAd: [{ ad_id: "a", frequency: 3.5 }] } });
    expect(r).toHaveLength(1);
    expect(r[0].finding_type).toBe("fatigue");
    expect(r[0].severity).toBe("warn");
    expect(r[0].ad_id).toBe("a");
  });

  it("uses retargeting threshold 5.0 when plan.is_retargeting=true", () => {
    const planRT = { plan_data: { test_structure: { is_retargeting: true } } };
    expect(evaluate({ plan: planRT, observed: { perAd: [{ ad_id: "a", frequency: 4.0 }] } })).toEqual([]);
    expect(evaluate({ plan: planRT, observed: { perAd: [{ ad_id: "a", frequency: 5.5 }] } })).toHaveLength(1);
  });

  it("FIRES on critical CTR decline (≥20% over 2 weeks)", () => {
    const r = evaluate({ plan: PLAN, observed: { perAd: [{ ad_id: "a", ctr_pct: 0.7, previous_ctr_pct: 1.0, ctr_compare_weeks: 2 }] } });
    expect(r).toHaveLength(1);
    expect(r[0].severity).toBe("warn");
  });

  it("recommends creative_rotation scoped to the ad", () => {
    const r = evaluate({ plan: PLAN, observed: { perAd: [{ ad_id: "a", frequency: 3.5 }] } });
    expect(r[0].recommendation.action_type).toBe("creative_rotation");
    expect(r[0].recommendation.entity_id).toBe("a");
  });
});

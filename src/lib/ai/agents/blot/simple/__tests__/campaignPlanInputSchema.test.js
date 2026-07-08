import { describe, it, expect } from "vitest";
import { campaignPlanInputSchema } from "../proposeCampaignPlan";

// Duration AND ad count are now Blot's owned, grounded decisions — the old
// `.default(14)` (duration) and "the plan sizes it" (ad count) were removed so
// neither is silently assumed. Both are required so the number Blot states is
// the number the plan builds.
describe("campaignPlanInputSchema — duration + ad count are required decisions", () => {
  const base = { daily_budget_cents: 10000, duration_days: 21, ad_count: 3 };

  it("rejects a plan with no duration_days (no house default)", () => {
    const { duration_days, ...noDuration } = base;
    expect(campaignPlanInputSchema.safeParse(noDuration).success).toBe(false);
  });

  it("rejects a plan with no ad_count (Blot must decide it, no silent sizing)", () => {
    const { ad_count, ...noAdCount } = base;
    expect(campaignPlanInputSchema.safeParse(noAdCount).success).toBe(false);
  });

  it("accepts a plan when Blot supplies the duration + ad count it chose", () => {
    const res = campaignPlanInputSchema.safeParse(base);
    expect(res.success).toBe(true);
    expect(res.data.duration_days).toBe(21); // passed through, never coerced to 14
    expect(res.data.ad_count).toBe(3); // Blot's number, honored downstream
  });
});

// The objective enum was the ONE entry block that made Blot tell users it can
// only run leads and sales campaigns — everything downstream (legal menu,
// routeObjective, buildUpperFunnelPlan, brief, push) already supported all
// five. Keep the full menu open here so the chat layer never contradicts the
// plan pipeline again.
describe("campaignPlanInputSchema — all five Meta objectives are buildable", () => {
  const base = { daily_budget_cents: 10000, duration_days: 21, ad_count: 3 };

  it.each(["SALES", "LEADS", "TRAFFIC", "AWARENESS", "ENGAGEMENT"])(
    "accepts objective %s",
    (objective) => {
      const res = campaignPlanInputSchema.safeParse({ ...base, objective });
      expect(res.success).toBe(true);
      expect(res.data.objective).toBe(objective);
    },
  );

  it("still rejects app promotion (no builder unblocked yet)", () => {
    expect(campaignPlanInputSchema.safeParse({ ...base, objective: "APP_PROMOTION" }).success).toBe(false);
  });

  it("defaults objective to SALES and objective_origin to blot_inferred", () => {
    const res = campaignPlanInputSchema.safeParse(base);
    expect(res.success).toBe(true);
    expect(res.data.objective).toBe("SALES");
    expect(res.data.objective_origin).toBe("blot_inferred");
  });

  it("carries objective_origin user_stated (the honor-but-advise signal)", () => {
    const res = campaignPlanInputSchema.safeParse({ ...base, objective: "TRAFFIC", objective_origin: "user_stated" });
    expect(res.success).toBe(true);
    expect(res.data.objective_origin).toBe("user_stated");
  });
});

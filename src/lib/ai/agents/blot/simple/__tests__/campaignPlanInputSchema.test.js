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

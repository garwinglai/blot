import { describe, it, expect } from "vitest";
import { campaignPlanInputSchema } from "../proposeCampaignPlan";

// Duration is now Blot's owned, grounded decision — the old .default(14)
// fallback was removed so the flight length can't be silently assumed.
describe("campaignPlanInputSchema — duration is a required decision, not a default", () => {
  it("rejects a plan with no duration_days (no house default)", () => {
    const res = campaignPlanInputSchema.safeParse({ daily_budget_cents: 10000 });
    expect(res.success).toBe(false);
  });

  it("accepts a plan when Blot supplies the duration it chose", () => {
    const res = campaignPlanInputSchema.safeParse({ daily_budget_cents: 10000, duration_days: 21 });
    expect(res.success).toBe(true);
    expect(res.data.duration_days).toBe(21); // passed through, never coerced to 14
  });
});

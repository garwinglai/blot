/**
 * getPlanAdAccountId / pinPlanAdAccount — the plan-pinned ad account contract.
 * A multi-account user has one integration row per account, so the plan records
 * which account this campaign runs on; push honors the pin and never re-picks.
 */
import { describe, it, expect } from "vitest";
import { getPlanAdAccountId, pinPlanAdAccount } from "../planAccessors";

describe("getPlanAdAccountId", () => {
  it("reads the plan-level ad_account_id", () => {
    expect(getPlanAdAccountId({ ad_account_id: "act_123" })).toBe("act_123");
  });

  it("returns null when unpinned", () => {
    expect(getPlanAdAccountId({})).toBeNull();
    expect(getPlanAdAccountId(null)).toBeNull();
    expect(getPlanAdAccountId({ ad_account_id: null })).toBeNull();
  });
});

describe("pinPlanAdAccount", () => {
  it("stamps ad_account_id without mutating the original", () => {
    const plan = { objective: "OUTCOME_LEADS" };
    const next = pinPlanAdAccount(plan, "act_999");
    expect(next.ad_account_id).toBe("act_999");
    expect(next.objective).toBe("OUTCOME_LEADS");
    expect(plan.ad_account_id).toBeUndefined();
  });

  it("round-trips with getPlanAdAccountId", () => {
    expect(getPlanAdAccountId(pinPlanAdAccount({}, "act_abc"))).toBe("act_abc");
  });

  it("handles a null plan", () => {
    expect(pinPlanAdAccount(null, "act_1")).toEqual({ ad_account_id: "act_1" });
  });
});

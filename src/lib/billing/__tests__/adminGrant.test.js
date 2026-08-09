import { describe, it, expect, vi, beforeEach } from "vitest";

const rpc = vi.fn();
vi.mock("@/services/database/admin", () => ({
  createAdminClient: () => ({ rpc }),
}));

const { grantAdminCredits, validateGrantAmount, MAX_GRANT, ADMIN_GRANT_REASON } = await import(
  "../adminGrant"
);

beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({ data: 6000, error: null });
});

describe("validateGrantAmount", () => {
  it("accepts a whole positive number", () => {
    expect(validateGrantAmount(5000)).toBeNull();
  });

  it("accepts a negative number so a mistake can be corrected", () => {
    expect(validateGrantAmount(-5000)).toBeNull();
  });

  it("rejects zero, fractions, and non-numbers", () => {
    expect(validateGrantAmount(0)).toBeTruthy();
    expect(validateGrantAmount(10.5)).toBeTruthy();
    expect(validateGrantAmount("5000")).toBeTruthy();
    expect(validateGrantAmount(NaN)).toBeTruthy();
    expect(validateGrantAmount(undefined)).toBeTruthy();
  });

  it("rejects an amount past the typo guard, in both directions", () => {
    expect(validateGrantAmount(MAX_GRANT)).toBeNull();
    expect(validateGrantAmount(MAX_GRANT + 1)).toBeTruthy();
    expect(validateGrantAmount(-(MAX_GRANT + 1))).toBeTruthy();
  });
});

describe("grantAdminCredits", () => {
  it("grants into the rollover (purchased) bucket, never the expiring one", async () => {
    const result = await grantAdminCredits({
      userId: "u1",
      credits: 5000,
      note: "  demo account  ",
      grantedBy: "team@blot.dev",
    });

    expect(result).toEqual({ ok: true, balance: 6000 });
    expect(rpc).toHaveBeenCalledWith("grant_credits", {
      p_user_id: "u1",
      p_amount: 5000,
      p_reason: ADMIN_GRANT_REASON,
      p_bucket: "rollover",
      p_metadata: { note: "demo account", granted_by: "team@blot.dev" },
    });
  });

  it("records who granted it and why, so a balance can be traced back", async () => {
    await grantAdminCredits({ userId: "u1", credits: 100, grantedBy: "gw@blot.dev" });
    expect(rpc.mock.calls[0][1].p_metadata).toEqual({ note: null, granted_by: "gw@blot.dev" });
  });

  it("never calls the RPC with an invalid amount", async () => {
    const result = await grantAdminCredits({ userId: "u1", credits: 0 });
    expect(result.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("requires a user", async () => {
    const result = await grantAdminCredits({ userId: null, credits: 5000 });
    expect(result.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("surfaces an RPC failure instead of reporting success", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    const result = await grantAdminCredits({ userId: "u1", credits: 5000 });
    expect(result).toEqual({ ok: false, error: "boom" });
  });
});

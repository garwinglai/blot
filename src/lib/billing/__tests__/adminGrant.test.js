import { describe, it, expect, vi, beforeEach } from "vitest";

const rpc = vi.fn();
const maybeSingle = vi.fn();
// Only removals read the balance first, so the query chain has to exist but is
// untouched on the grant path — which is itself worth asserting.
const from = vi.fn(() => ({
  select: () => ({ eq: () => ({ maybeSingle }) }),
}));

vi.mock("@/services/database/admin", () => ({
  createAdminClient: () => ({ rpc, from }),
}));

const { grantAdminCredits, validateGrantAmount, MAX_GRANT, ADMIN_GRANT_REASON } = await import(
  "../adminGrant"
);

beforeEach(() => {
  rpc.mockReset();
  from.mockClear();
  maybeSingle.mockReset();
  rpc.mockResolvedValue({ data: 6000, error: null });
  maybeSingle.mockResolvedValue({ data: { balance: 5000 }, error: null });
});

describe("validateGrantAmount", () => {
  it("accepts a whole positive number", () => {
    expect(validateGrantAmount(5000)).toBeNull();
  });

  it("accepts a negative number — that is how credits are removed", () => {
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

describe("grantAdminCredits — adding", () => {
  it("grants into the rollover (purchased) bucket, never the expiring one", async () => {
    const result = await grantAdminCredits({
      userId: "u1",
      credits: 5000,
      note: "  demo account  ",
      grantedBy: "team@blot.dev",
    });

    expect(result).toEqual({ ok: true, balance: 6000, applied: 5000, requested: 5000 });
    expect(rpc).toHaveBeenCalledWith("grant_credits", {
      p_user_id: "u1",
      p_amount: 5000,
      p_reason: ADMIN_GRANT_REASON,
      p_bucket: "rollover",
      p_metadata: { note: "demo account", granted_by: "team@blot.dev" },
    });
  });

  it("does not read the balance when adding — there is nothing to clamp against", async () => {
    await grantAdminCredits({ userId: "u1", credits: 5000 });
    expect(from).not.toHaveBeenCalled();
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

describe("grantAdminCredits — removing", () => {
  it("takes credits off the purchased pool, same bucket as a grant", async () => {
    const result = await grantAdminCredits({
      userId: "u1",
      credits: -2000,
      note: "wrong account",
      grantedBy: "team@blot.dev",
    });

    expect(result.ok).toBe(true);
    expect(result.applied).toBe(-2000);
    expect(rpc.mock.calls[0][1]).toMatchObject({
      p_user_id: "u1",
      p_amount: -2000,
      p_bucket: "rollover",
    });
  });

  // The whole reason the clamp lives in the app layer. `grant_credits` floors the
  // BALANCE with GREATEST(...,0) but writes the full requested amount as the
  // ledger `delta` — so without this, removing 9,000 from a 5,000 balance moves
  // 5,000 and records -9,000. The ledger would claim a withdrawal that never
  // happened, and anything summing delta would be wrong by the difference.
  it("clamps a removal to what they actually hold, so the ledger equals the money", async () => {
    maybeSingle.mockResolvedValue({ data: { balance: 5000 }, error: null });
    const result = await grantAdminCredits({ userId: "u1", credits: -9000 });

    expect(result.applied).toBe(-5000);
    expect(result.requested).toBe(-9000);
    expect(rpc.mock.calls[0][1].p_amount).toBe(-5000);
  });

  it("leaves evidence on a clamped row and keeps an unclamped one clean", async () => {
    maybeSingle.mockResolvedValue({ data: { balance: 5000 }, error: null });
    await grantAdminCredits({ userId: "u1", credits: -9000, grantedBy: "gw@blot.dev" });
    expect(rpc.mock.calls[0][1].p_metadata).toEqual({
      note: null,
      granted_by: "gw@blot.dev",
      requested: -9000,
      clamped: true,
    });

    rpc.mockClear();
    await grantAdminCredits({ userId: "u1", credits: -1000, grantedBy: "gw@blot.dev" });
    expect(rpc.mock.calls[0][1].p_metadata).toEqual({ note: null, granted_by: "gw@blot.dev" });
  });

  it("refuses when there is nothing to remove rather than writing a no-op row", async () => {
    maybeSingle.mockResolvedValue({ data: { balance: 0 }, error: null });
    const result = await grantAdminCredits({ userId: "u1", credits: -5000 });

    expect(result.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("treats a missing credits row as nothing to remove", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    const result = await grantAdminCredits({ userId: "u1", credits: -5000 });

    expect(result.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  // A failed balance read must not fall through to an unclamped removal — that
  // would be the exact bug the clamp exists to prevent, reintroduced on an error.
  it("aborts when the balance cannot be read", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: { message: "db down" } });
    const result = await grantAdminCredits({ userId: "u1", credits: -5000 });

    expect(result).toEqual({ ok: false, error: "db down" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("still respects the typo guard on the way down", async () => {
    const result = await grantAdminCredits({ userId: "u1", credits: -(MAX_GRANT + 1) });
    expect(result.ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * getTrialRecord's failure modes, which is the whole reason this file exists.
 * The happy path is one select; the interesting cases are the three ways it can
 * come back empty, only ONE of which may fall back to the account's created_at.
 */

const maybeSingle = vi.fn();
const insert = vi.fn();
const update = vi.fn();

vi.mock("@/services/database/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle }) }),
      insert,
      update: (...args) => {
        update(...args);
        return { eq: () => ({ error: null }) };
      },
    }),
  }),
}));

const { getTrialRecord, extendTrial } = await import("../trialStore");

const ACCOUNT_CREATED = "2026-08-10T03:04:50.000Z";
const ROW_STARTED = "2026-09-01T05:37:28.000Z";

beforeEach(() => {
  maybeSingle.mockReset();
  insert.mockReset().mockResolvedValue({ error: null });
  update.mockReset();
});

describe("getTrialRecord", () => {
  it("prefers the row over the account's created_at", async () => {
    maybeSingle.mockResolvedValue({
      data: { trial_started_at: ROW_STARTED, trial_extra_days: 5 },
      error: null,
    });
    expect(await getTrialRecord({ email: "a@b.com", accountCreatedAt: ACCOUNT_CREATED }))
      .toEqual({ startedAt: ROW_STARTED, extraDays: 5 });
  });

  it("falls back to created_at when there is genuinely no row", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    expect(await getTrialRecord({ email: "a@b.com", accountCreatedAt: ACCOUNT_CREATED }))
      .toEqual({ startedAt: ACCOUNT_CREATED, extraDays: 0 });
  });

  it("FAILS OPEN on a query error instead of substituting created_at", async () => {
    // ⚠️ The regression this guards: a seeded account's trial_started_at is LATER
    // than its auth created_at, so quietly reading created_at on a failed select
    // declares a live trial expired and paywalls a real customer. Also the exact
    // shape of "deployed before the migration ran".
    maybeSingle.mockResolvedValue({
      data: null,
      error: { message: 'column trial_grants.trial_extra_days does not exist' },
    });
    expect(await getTrialRecord({ email: "a@b.com", accountCreatedAt: ACCOUNT_CREATED }))
      .toEqual({ startedAt: null, extraDays: 0 });
  });

  it("falls back to created_at when the read throws", async () => {
    maybeSingle.mockRejectedValue(new Error("socket hang up"));
    expect(await getTrialRecord({ email: "a@b.com", accountCreatedAt: ACCOUNT_CREATED }))
      .toEqual({ startedAt: ACCOUNT_CREATED, extraDays: 0 });
  });
});

describe("extendTrial", () => {
  it("accrues onto existing comped days without touching the start date", async () => {
    maybeSingle.mockResolvedValue({
      data: { trial_started_at: ROW_STARTED, trial_extra_days: 3 },
      error: null,
    });
    const res = await extendTrial({ email: "a@b.com", days: 4 });

    expect(res).toMatchObject({ ok: true, extraDays: 7, startedAt: ROW_STARTED });
    // The whole point of the column: the clock is never written.
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][0]).not.toHaveProperty("trial_started_at");
    expect(update.mock.calls[0][0].trial_extra_days).toBe(7);
  });

  it("backfills a missing row at the account's created_at, never at now()", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    const res = await extendTrial({
      email: "a@b.com",
      days: 5,
      accountCreatedAt: ACCOUNT_CREATED,
    });

    expect(res).toMatchObject({ ok: true, extraDays: 5, startedAt: ACCOUNT_CREATED });
    // Stamping now() here would shove the start date forward and gift a fresh
    // window on top of the 5 days being comped.
    expect(insert.mock.calls[0][0].trial_started_at).toBe(ACCOUNT_CREATED);
  });

  it("refuses a zero or unreadable number of days", async () => {
    for (const days of [0, "", "abc", null, undefined, NaN]) {
      expect((await extendTrial({ email: "a@b.com", days })).ok, String(days)).toBe(false);
    }
    expect(maybeSingle).not.toHaveBeenCalled();
  });

  it("refuses an account with no email, since the row is keyed on one", async () => {
    expect((await extendTrial({ email: null, days: 5 })).ok).toBe(false);
  });
});

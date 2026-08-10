import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * The bug this guards: a failed Fal generation refunded the user's credits but
 * left `est_cost_usd` on the original debit row, so /admin/revenue and
 * /admin/cogs kept counting the cost of generations that never happened —
 * inflating AI cost and understating margin.
 */

const state = {};

const makeAdmin = () => ({
  rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
  from: vi.fn(() => {
    const q = {
      _filters: {},
      select: () => q,
      eq: (col, val) => { q._filters[col] = val; return q; },
      // limit() terminates the SELECT chain — capture its filters here, before
      // the follow-up update() replaces the tracked query object.
      limit: () => {
        state.selectFilters = { ...q._filters };
        return Promise.resolve({ data: state.selectRows, error: state.selectError || null });
      },
      update: (patch) => {
        state.updates.push(patch);
        return { eq: (_c, id) => { state.updatedId = id; return Promise.resolve({ error: state.updateError || null }); } };
      },
    };
    return q;
  }),
});

vi.mock("@/services/database/admin", () => ({ createAdminClient: () => state.admin }));
vi.mock("@/services/stripe", () => ({ getStripe: () => ({}) }));

const { refundGeneration } = await import("../credits");

beforeEach(() => {
  state.admin = makeAdmin();
  state.updates = [];
  state.updatedId = null;
  state.selectRows = [{ id: "ledger-1", est_cost_usd: 1.75, metadata: { slug: "fal/veo" } }];
  state.selectError = null;
  state.updateError = null;
});

describe("refundGeneration COGS reversal", () => {
  it("zeroes the recorded cost on the debit the refund undoes", async () => {
    await refundGeneration({
      userId: "u1", slug: "fal-ai/flux/dev", reservationId: "res-abc", fromSub: 40,
    });

    expect(state.updates).toHaveLength(1);
    expect(state.updates[0].est_cost_usd).toBe(0);
    expect(state.updatedId).toBe("ledger-1");
  });

  it("keeps the original figure in metadata so the write is auditable", async () => {
    await refundGeneration({ userId: "u1", slug: "fal-ai/flux/dev", reservationId: "res-abc" });

    expect(state.updates[0].metadata).toMatchObject({
      slug: "fal/veo",            // pre-existing metadata survives
      cogs_reversed_usd: 1.75,    // what it used to be
    });
  });

  it("targets the row by reservation id, not by newest-for-this-user", async () => {
    await refundGeneration({ userId: "u1", slug: "fal-ai/flux/dev", reservationId: "res-abc" });

    expect(state.selectFilters).toMatchObject({
      user_id: "u1",
      reason: "debit",
      "metadata->>reservation_id": "res-abc",
    });
  });

  it("still refunds the credits when no reservation id is available", async () => {
    await refundGeneration({ userId: "u1", slug: "fal-ai/flux/dev", fromSub: 40 });

    expect(state.admin.rpc).toHaveBeenCalledWith("grant_credits", expect.objectContaining({
      p_reason: "refund",
    }));
    expect(state.updates).toHaveLength(0); // nothing to match on, so no update
  });

  it("does not rewrite a row whose cost is already zero", async () => {
    state.selectRows = [{ id: "ledger-1", est_cost_usd: 0, metadata: {} }];
    await refundGeneration({ userId: "u1", slug: "fal-ai/flux/dev", reservationId: "res-abc" });
    expect(state.updates).toHaveLength(0);
  });

  it("never throws when the reversal fails — the credits are already back", async () => {
    state.selectError = { message: "connection reset" };
    await expect(
      refundGeneration({ userId: "u1", slug: "fal-ai/flux/dev", reservationId: "res-abc", fromSub: 40 }),
    ).resolves.toBeUndefined();
    expect(state.admin.rpc).toHaveBeenCalled(); // refund still happened
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * The bug this guards: a brand-new account showed ~2% of its signup grant already
 * spent before the user had typed anything. The onboarding brand import bills two
 * Firecrawl scrapes and four LLM calls (~67 credits of a 3,000-credit grant), and
 * the import route waived only the OUT-OF-CREDITS GATE, not the debit — so the
 * comment said "free during onboarding" while the meter charged anyway.
 *
 * A new account must land on its full grant. `comped` is how: the work is still
 * metered (we need the COGS of acquiring a user) but the row is written at
 * delta 0, so no balance reader can move the user's balance.
 */

const state = {};

const makeAdmin = () => ({
  rpc: vi.fn().mockResolvedValue({ data: [{ ok: true, balance: 100 }], error: null }),
  from: vi.fn((table) => {
    const q = {
      select: () => q,
      eq: () => q,
      maybeSingle: () => Promise.resolve({ data: state.userCredits, error: null }),
      insert: (row) => {
        state.inserts.push({ table, row });
        return Promise.resolve({ error: null });
      },
    };
    return q;
  }),
});

vi.mock("@/services/database/admin", () => ({ createAdminClient: () => state.admin }));
vi.mock("@/services/stripe", () => ({ getStripe: () => ({}) }));

const { debitLLM, debitScrape, meterForLLM, meterFor } = await import("../credits");

beforeEach(() => {
  state.admin = makeAdmin();
  state.inserts = [];
  state.userCredits = { balance: 3000, subscription_balance: 0 };
});

const tokens = { inputTokens: 7527, outputTokens: 685, totalTokens: 8212 };

describe("comped onboarding work", () => {
  it("writes a ledger row that cannot move the balance", async () => {
    await debitLLM({ userId: "u1", model: "claude-sonnet", tokens, action: "brand", comped: true });

    // The debit RPC is the ONLY thing that decrements a balance. Never called.
    expect(state.admin.rpc).not.toHaveBeenCalled();

    const { table, row } = state.inserts[0];
    expect(table).toBe("credit_ledger");
    expect(row.delta).toBe(0);
    expect(row.reason).toBe("comp");
    // Balance is unchanged, so balance_after is simply the current balance.
    expect(row.balance_after).toBe(3000);
  });

  // The point of comping rather than skipping the meter: onboarding is free to
  // THEM, not to US, and the cost of acquiring a user has to stay countable.
  it("still records the real dollar cost so COGS is not blinded", async () => {
    await debitLLM({ userId: "u1", model: "claude-sonnet", tokens, action: "brand", comped: true });

    const { row } = state.inserts[0];
    // 7527 fresh input @ $3/M + 685 output @ $15/M = $0.0329
    expect(row.est_cost_usd).toBeCloseTo(0.032856, 5);
    expect(row.model).toBe("claude-sonnet");
    expect(row.action).toBe("brand");
    // What we chose not to bill — the number that says if the giveaway is sized right.
    // $0.032856 at 100 credits/$ = 3.29, rounded to nearest = 3.
    expect(row.metadata.would_have_charged).toBe(3);
    expect(row.metadata.comped).toBe(true);
  });

  // Firecrawl rides the SAME meter (recordScrapeUsage reads it from
  // AsyncLocalStorage), so comping the LLM calls without the scrapes would still
  // have left 4 credits on the user's bill.
  it("comps the Firecrawl scrapes too, not just the LLM calls", async () => {
    await debitScrape({ userId: "u1", pages: 3, comped: true });

    expect(state.admin.rpc).not.toHaveBeenCalled();
    expect(state.inserts[0].row.delta).toBe(0);
    expect(state.inserts[0].row.est_cost_usd).toBeCloseTo(0.003, 5);
    expect(state.inserts[0].row.metadata.pages).toBe(3);
  });

  // The safety property. `comped` is a property of the CALL SITE, never of the
  // user — three onboarding routes pass it and nothing else does. If it defaulted
  // on, a user who skipped onboarding would chat for free forever.
  it("defaults to charging, so a call site that says nothing still bills", async () => {
    await debitLLM({ userId: "u1", model: "claude-sonnet", tokens, action: "chat" });

    expect(state.admin.rpc).toHaveBeenCalled();
    expect(state.inserts).toHaveLength(0);

    const args = state.admin.rpc.mock.calls[0][1];
    expect(args.p_amount).toBe(3);
  });

  it("builds meters that are not comped unless asked", () => {
    const ctx = { userId: "u1", supabase: {} };
    expect(meterForLLM(ctx, "chat").comped).toBe(false);
    expect(meterFor(ctx, "image").comped).toBe(false);
    expect(meterForLLM(ctx, "brand", { comped: true }).comped).toBe(true);
  });
});

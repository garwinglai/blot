import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Spend on people who have no account: the /start brand crawl and landing audit,
 * and the three free tools.
 *
 * ⚠️ THE GAP THIS CLOSES. Every one of those paths was correctly marked
 * "unmetered by design" — there is genuinely nobody to bill — and the effect was
 * that the money vanished. The whole credit_ledger held 27 comp rows worth $0.26
 * while a single /start visit runs a seven-page Firecrawl crawl plus several LLM
 * calls. "Nobody pays" and "nobody counts" were treated as one decision; only the
 * first had ever been made.
 *
 * It became urgent with the no-card trial: the true cost of acquiring a customer
 * is this spend PLUS their trial, so leaving this at zero flatters margin exactly
 * where the money starts going out.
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

const { recordLLMUsage, recordScrapeUsage, recordWebSearchUsage } = await import("../credits");
const { runWithUsageMeter } = await import("../usageContext");
const { PUBLIC_SPEND_SOURCES } = await import("../publicSpend");

const PUBLIC = { publicSource: PUBLIC_SPEND_SOURCES.ONBOARDING, action: "brand" };
const tokens = { inputTokens: 7527, outputTokens: 685, totalTokens: 8212 };

beforeEach(() => {
  state.admin = makeAdmin();
  state.inserts = [];
  state.userCredits = { balance: 300, subscription_balance: 0 };
});

const rowsIn = (table) => state.inserts.filter((i) => i.table === table).map((i) => i.row);

describe("spend with no account behind it", () => {
  it("records an LLM call to public_spend and charges nobody", async () => {
    await runWithUsageMeter(PUBLIC, () =>
      recordLLMUsage({ meter: PUBLIC, model: "claude-sonnet", usage: tokens }),
    );

    const rows = rowsIn("public_spend");
    expect(rows).toHaveLength(1);
    expect(rows[0].source).toBe("onboarding");
    expect(rows[0].model).toBe("claude-sonnet");
    // 7527 input @ $3/M + 685 output @ $15/M
    expect(Number(rows[0].est_cost_usd)).toBeCloseTo(0.032856, 5);

    // The two things that can move a balance. Neither may fire.
    expect(state.admin.rpc).not.toHaveBeenCalled();
    expect(rowsIn("credit_ledger")).toHaveLength(0);
  });

  it("records Firecrawl pages, which is the spend that was most invisible", async () => {
    // A /start brand crawl is 7 pages; a landing read is 2 (phone + desktop).
    await runWithUsageMeter(PUBLIC, () => recordScrapeUsage({ pages: 7 }));

    const rows = rowsIn("public_spend");
    expect(rows).toHaveLength(1);
    expect(rows[0].action).toBe("scrape");
    expect(Number(rows[0].est_cost_usd)).toBeCloseTo(0.007, 6);
    expect(rows[0].metadata.pages).toBe(7);
    expect(state.admin.rpc).not.toHaveBeenCalled();
  });

  it("records a Tavily search at its real depth", async () => {
    await runWithUsageMeter(PUBLIC, () => recordWebSearchUsage({ searches: 1, depth: "advanced" }));

    const rows = rowsIn("public_spend");
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].est_cost_usd)).toBeCloseTo(0.016, 6);
    expect(state.admin.rpc).not.toHaveBeenCalled();
  });

  /**
   * ⚠️ THE SAFETY PROPERTY, AND THE REASON A PUBLIC METER HAS NO userId FIELD AT
   * ALL RATHER THAN A NULL ONE. Everything downstream decides "should I charge?"
   * by reading meter.userId. If a public scope could ever carry one, a stranger's
   * onboarding would silently debit whoever's id leaked into it.
   */
  it("cannot debit, because there is no user in the scope to debit", async () => {
    await runWithUsageMeter(PUBLIC, async () => {
      await recordLLMUsage({ meter: PUBLIC, model: "claude-opus", usage: tokens });
      await recordScrapeUsage({ pages: 2 });
      await recordWebSearchUsage({ searches: 2 });
    });

    expect(PUBLIC.userId).toBeUndefined();
    expect(state.admin.rpc).not.toHaveBeenCalled();
    expect(rowsIn("credit_ledger")).toHaveLength(0);
    expect(rowsIn("public_spend")).toHaveLength(3);
  });

  /**
   * Outside any scope, nothing is recorded and nothing is charged — the old
   * behaviour, preserved. A background job with no meter must stay silent rather
   * than start filing rows under a source it cannot name.
   */
  it("stays silent with no scope at all", async () => {
    await recordScrapeUsage({ pages: 3 });
    await recordWebSearchUsage({ searches: 1 });
    expect(state.inserts).toHaveLength(0);
    expect(state.admin.rpc).not.toHaveBeenCalled();
  });
});

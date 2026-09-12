/**
 * ## ⚠️ THE BUDGET BEAT HALF OF consult_budget_assessment
 *
 * Only the no-objective path is covered here. Everything past it is the projection
 * engine, which has its own tests and needs a live funnel estimator; this file is about
 * the one thing the budget rung depends on, which is that the owner's number SURVIVES
 * THE TURN.
 *
 * Why the tool grew this path at all: live 2026-09-12 the owner typed "$50/day" at
 * 00:31:18 and nothing on the planning path could store it — the strategy document's
 * budget field is written here, and here required an objective. Four turns later Blot
 * asked what amount they were comfortable spending per day. They had already answered.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const persistStrategyFields = vi.fn();
vi.mock("@/lib/ads/strategy/persistStrategy", () => ({
  persistStrategyFields: (...a) => persistStrategyFields(...a),
  persistStrategyField: vi.fn(),
  persistStrategyNarration: vi.fn(),
  reaffirmStrategyField: vi.fn(),
}));

const { createConsultBudgetAssessmentTool } = await import("../consultBudgetAssessment");
const { STATUS, SOURCE } = await import("@/lib/ads/strategy/strategyShape");

const ctx = (over = {}) => ({
  supabase: {}, userId: "u1", conversationId: "c1",
  conversation: { metadata: { active_product_id: "p1" } },
  adCurrency: "USD",
  brandKit: null,
  ...over,
});

const run = (args, over) =>
  createConsultBudgetAssessmentTool(ctx(over)).execute({ audience_role: "cold", country: "US", ...args })
    .then(JSON.parse);

beforeEach(() => {
  persistStrategyFields.mockReset();
  persistStrategyFields.mockResolvedValue({ persisted: true });
});

describe("called with a daily number and no objective", () => {
  it("records the number on the strategy document", async () => {
    await run({ daily_budget_cents: 5000 });
    expect(persistStrategyFields).toHaveBeenCalledTimes(1);
    const call = persistStrategyFields.mock.calls[0][0];
    expect(call.productId).toBe("p1");
    expect(call.patches).toEqual([{
      name: "budget",
      value: { daily_cents: 5000, currency: "USD" },
      status: STATUS.SETTLED,
      source: SOURCE.OWNER_STATED,
    }]);
  });

  /**
   * ⚠️ THE POINT OF THE EARLY RETURN. Every figure past it is computed FOR an objective:
   * break-even against a purchase or a lead, the learning floor at fifty of THAT event a
   * week, a cost per THAT result. With no objective there is nothing honest to compute.
   */
  it("prices nothing at all", async () => {
    const out = await run({ daily_budget_cents: 5000 });
    expect(out.budget_recorded).toBe(true);
    expect(out.daily_budget_display).toBe("$50");
    expect(out).not.toHaveProperty("funnelProjection");
    expect(out).not.toHaveProperty("breakEvenROAS");
    expect(out).not.toHaveProperty("viability");
    expect(out).not.toHaveProperty("industryBenchmarks");
  });

  it("sends the objective back sized to the number they just gave", async () => {
    const out = await run({ daily_budget_cents: 5000 });
    expect(out.next).toMatch(/SIZE IT TO THIS NUMBER/);
    expect(out.next).toMatch(/set_campaign_goal/);
  });

  /**
   * ⚠️ A WRITE THAT DID NOT HAPPEN MUST NOT REPORT AS ONE. The strategy document is keyed
   * to a product and refuses a write without one. Saying "recorded" anyway is precisely
   * the defect this rung exists to stop: Blot tells them the number is on file, the rung
   * reopens next turn, and they are asked for it a second time.
   */
  it("does not claim a record it failed to write", async () => {
    persistStrategyFields.mockResolvedValue({ persisted: false, skipped: "write_failed" });
    const out = await run({ daily_budget_cents: 5000 });
    expect(out.budget_recorded).toBe(false);
    expect(out.next).toMatch(/could NOT be saved/);
    expect(out.next).toMatch(/must not say it is/);
  });

  it("does not claim a record when no product is anchored to write it against", async () => {
    const out = await run({ daily_budget_cents: 5000 }, { conversation: { metadata: {} } });
    expect(persistStrategyFields).not.toHaveBeenCalled();
    expect(out.budget_recorded).toBe(false);
  });

  it("survives a write that throws", async () => {
    persistStrategyFields.mockRejectedValue(new Error("network"));
    const out = await run({ daily_budget_cents: 5000 });
    expect(out.budget_recorded).toBe(false);
  });

  /** No objective AND no number is a call with nothing in it, not a benchmark question. */
  it("asks for the number when it was handed neither", async () => {
    const out = await run({});
    expect(out.error).toBe("nothing_to_record");
    expect(persistStrategyFields).not.toHaveBeenCalled();
  });

  it("writes the account's own currency, not dollars by assumption", async () => {
    await run({ daily_budget_cents: 5000 }, { adCurrency: "GBP" });
    expect(persistStrategyFields.mock.calls[0][0].patches[0].value.currency).toBe("GBP");
  });
});

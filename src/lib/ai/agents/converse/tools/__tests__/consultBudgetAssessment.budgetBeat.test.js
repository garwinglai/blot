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

const { createConsultBudgetAssessmentTool, objectiveStanding } = await import("../consultBudgetAssessment");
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

/**
 * ## ⚠️ WHO THOUGHT OF IT AND WHETHER THEY AGREED ARE DIFFERENT FACTS
 *
 * `objective_origin` answers only the first. Live 2026-09-12 Blot recommended Leads, the
 * owner replied "leads sounds right", and the tool was honestly told `blot_inferred` —
 * because Blot DID infer it. The objective was recorded as a proposal, `wasAgreed` read
 * false, the goal rung stayed open, and the next message asked them to pick an objective
 * again. They had just picked one.
 */
describe("how firmly the objective gets recorded", () => {
  const transcript = [
    { role: "assistant", content: "At $50/day a Sales campaign can't get enough signal. Leads or subscriptions?" },
    { role: "user", content: "leads sounds right" },
  ];

  it("settles it as AGREED when their words are really in the transcript", () => {
    expect(objectiveStanding({
      objectiveOrigin: "blot_inferred", ownerSaid: "leads sounds right", transcript,
    })).toEqual({ status: STATUS.SETTLED, source: SOURCE.OWNER_AGREED, ownerSaid: "leads sounds right" });
  });

  /** ⚠️ AGREED, NOT STATED. They took Blot's pick; they did not arrive with it. */
  it("keeps stated and agreed apart", () => {
    expect(objectiveStanding({ objectiveOrigin: "user_stated", transcript }))
      .toMatchObject({ status: STATUS.SETTLED, source: SOURCE.OWNER_STATED });
  });

  /** Nothing was put to them, so nothing has been agreed however the model phrases it. */
  it("stays a proposal when Blot only made a statement", () => {
    expect(objectiveStanding({
      objectiveOrigin: "blot_inferred",
      transcript: [
        { role: "assistant", content: "Leads makes more sense for a SaaS trial." },
        { role: "user", content: "tell me about the pixel" },
      ],
    })).toMatchObject({ status: STATUS.PROPOSED, source: SOURCE.BLOT_PROPOSED });
  });

  /**
   * ⚠️ A QUOTE THE OWNER NEVER TYPED IS NOT RECORDED AS THEIR WORDS. The rung still
   * closes here, because the transcript shows they answered the question — but what goes
   * on the record is what they really typed, never the model's version of it. A fabricated
   * quote surviving into `owner_said` is how Blot ends up quoting the owner back to
   * themselves saying something they did not say.
   */
  it("never records a quote that is not in the transcript", () => {
    const out = objectiveStanding({
      objectiveOrigin: "blot_inferred",
      ownerSaid: "yes absolutely run the leads campaign",
      transcript,
    });
    expect(out.ownerSaid).toBe("leads sounds right");
    expect(out.ownerSaid).not.toMatch(/absolutely/);
  });

  /** ⚠️ FAILS OPEN WITH NO HISTORY — ownerReallySaid's own contract. */
  it("does not refuse everything when there is no transcript to check", () => {
    expect(objectiveStanding({
      objectiveOrigin: "blot_inferred", ownerSaid: "leads sounds right", transcript: [],
    })).toMatchObject({ source: SOURCE.OWNER_AGREED });
  });
});

/**
 * ## ⚠️ ASKING THE MODEL FOR THE QUOTE DID NOT WORK, SO THE ANSWER IS DERIVED
 *
 * Adding `objective_owner_said` was the obvious fix and it failed on the very next
 * dogfood run: Blot recommended Leads, the owner answered "leads sounds right", and the
 * parameter was simply not passed. A field the model has to remember is a field the model
 * will forget. `ownerAnsweredAQuestion` needs nothing from the model at all.
 */
describe("closing the goal rung without the model's help", () => {
  const answered = [
    { role: "assistant", content: "Leads makes more sense here. What do you think. Go with Leads?" },
    { role: "user", content: "leads sounds right" },
  ];

  it("settles on an answer to Blot's question even with no quote passed", () => {
    expect(objectiveStanding({ objectiveOrigin: "blot_inferred", transcript: answered }))
      .toEqual({
        status: STATUS.SETTLED,
        source: SOURCE.OWNER_AGREED,
        ownerSaid: "leads sounds right",
      });
  });

  /** A statement Blot never turned into a question has not been answered by anyone. */
  it("stays a proposal when Blot never asked", () => {
    expect(objectiveStanding({
      objectiveOrigin: "blot_inferred",
      transcript: [
        { role: "assistant", content: "Leads makes more sense here." },
        { role: "user", content: "ok" },
      ],
    })).toMatchObject({ status: STATUS.PROPOSED });
  });

  it("stays a proposal when the owner has not replied yet", () => {
    expect(objectiveStanding({
      objectiveOrigin: "blot_inferred",
      transcript: [{ role: "assistant", content: "Go with Leads?" }],
    })).toMatchObject({ status: STATUS.PROPOSED });
  });

  /** A real quote still wins, because it records their words rather than the last message. */
  it("prefers the quote when one was passed", () => {
    expect(objectiveStanding({
      objectiveOrigin: "blot_inferred", ownerSaid: "leads sounds right", transcript: answered,
    }).ownerSaid).toBe("leads sounds right");
  });
});

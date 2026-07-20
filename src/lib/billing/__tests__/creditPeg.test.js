import { describe, it, expect } from "vitest";
import {
  CREDITS_PER_USD, usdToCredits, PLANS, PAID_PLAN_IDS,
  TOPUP_PER_CREDIT_USD, creditsForTopupUsd,
  GEN_COSTS_USD, creditsForGeneration, costUsdForGeneration,
  LLM_PRICES, creditsForLLM, costUsdForLLM,
} from "../creditConfig";

const UNIT_USD = 1 / CREDITS_PER_USD; // what one credit is worth in COGS

// Realistic turn shapes: [inputTokens, outputTokens]. The first is a light chat
// turn, the last a long campaign-planning turn with a big prompt.
const TURNS = [[6000, 400], [20000, 900], [60000, 2500]];

describe("the credit peg", () => {
  // `usdToCredits` is ceil-based, so every charge rounds UP by less than one
  // credit. That makes the credit unit itself the worst-case overcharge — which
  // is exactly why the unit has to stay small. At the old $0.01 unit this same
  // bound was 10x wider, and a $0.0021 chat turn billed a full cent (376% over).
  it("never overcharges by more than one credit", () => {
    const cases = [
      ...Object.keys(GEN_COSTS_USD).map((slug) => ({
        label: slug, usd: costUsdForGeneration(slug), credits: creditsForGeneration(slug),
      })),
      ...Object.keys(LLM_PRICES).flatMap((model) =>
        TURNS.map(([i, o]) => {
          const usage = { inputTokens: i, outputTokens: o };
          return { label: `${model} ${i}/${o}`, usd: costUsdForLLM(model, usage), credits: creditsForLLM(model, usage) };
        })),
    ];
    for (const c of cases) {
      const overUsd = c.credits / CREDITS_PER_USD - c.usd;
      expect(overUsd, c.label).toBeLessThan(UNIT_USD + 1e-12);
      expect(overUsd, c.label).toBeGreaterThanOrEqual(0); // never UNDER-charge either
    }
  });

  // The bound above is only meaningful if a credit is small relative to what we
  // sell. If the unit ever grew past the cheapest action, "at most one credit"
  // would silently become "at most double".
  it("keeps the credit unit under the cheapest thing we sell", () => {
    expect(UNIT_USD).toBeLessThanOrEqual(Math.min(...Object.values(GEN_COSTS_USD)));
  });

  // The point of the rescale: a cheaper model has to reach the user as fewer
  // credits. It does NOT on the smallest turns — flash-lite and 2.5-flash both
  // bill 3 credits at 6000/400 despite a 25% cost gap, because ceil() still
  // dominates down there. This test pins where the saving actually becomes
  // visible so a future unit change can't quietly push that line further out.
  it("passes a cheaper model through as fewer credits on normal-sized turns", () => {
    const cheaper = (i, o) => {
      const usage = { inputTokens: i, outputTokens: o };
      return creditsForLLM("gemini-3.1-flash-lite", usage) < creditsForLLM("gemini-2.5-flash", usage);
    };
    expect(cheaper(20000, 900)).toBe(true);
    expect(cheaper(60000, 2500)).toBe(true);
    expect(cheaper(6000, 400)).toBe(false); // documented floor, not an endorsement
  });

  it("bills at least one credit for any usage", () => {
    expect(usdToCredits(0.0000001)).toBe(1);
    expect(usdToCredits(0)).toBe(1);
  });
});

describe("plan economics survive the rescale", () => {
  // Credits are DERIVED from COGS, so credits/CREDITS_PER_USD is the real dollar
  // cost of a fully-consumed plan. Markup is therefore a property of the plan
  // price and must not move when the unit does.
  it("keeps every paid plan's markup above 3x COGS", () => {
    for (const id of PAID_PLAN_IDS) {
      const plan = PLANS[id];
      expect(plan.priceUsd / (plan.credits / CREDITS_PER_USD), `${id} markup`).toBeGreaterThanOrEqual(3);
    }
  });

  it("prices top-ups above the best subscription rate, so subscribing still wins", () => {
    const bestSubRate = Math.min(...PAID_PLAN_IDS.map((id) => PLANS[id].priceUsd / PLANS[id].credits));
    expect(TOPUP_PER_CREDIT_USD).toBeGreaterThan(bestSubRate);
  });

  it("buys the advertised credits at each top-up preset", () => {
    expect(creditsForTopupUsd(5)).toBe(1000);
    expect(creditsForTopupUsd(20)).toBe(4000);
    expect(creditsForTopupUsd(50)).toBe(10000);
  });

  it("orders paid plans by increasing credits", () => {
    const credits = PAID_PLAN_IDS.map((id) => PLANS[id].credits);
    expect([...credits].sort((a, b) => a - b)).toEqual(credits);
  });
});

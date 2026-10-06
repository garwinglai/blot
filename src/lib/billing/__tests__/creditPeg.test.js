import { describe, it, expect } from "vitest";
import {
  CREDITS_PER_USD, usdToCredits, PLANS, PAID_PLAN_IDS,
  TOPUP_PER_CREDIT_USD, creditsForTopupUsd,
  GEN_COSTS_USD, creditsForGeneration, costUsdForGeneration,
  LLM_PRICES, creditsForLLM, costUsdForLLM,
  SCRAPE_COST_USD, creditsForScrape, BUNDLED_ACTIONS,
  TAVILY_USD_PER_CREDIT, TAVILY_CREDITS_PER_SEARCH,
  tavilyCreditsFor, costUsdForWebSearch, creditsForWebSearch,
} from "../creditConfig";

const UNIT_USD = 1 / CREDITS_PER_USD; // what one credit is worth in COGS

// Realistic turn shapes: [inputTokens, outputTokens]. The first is a light chat
// turn, the last a long campaign-planning turn with a big prompt.
const TURNS = [[6000, 400], [20000, 900], [60000, 2500]];

describe("the credit peg", () => {
  // `usdToCredits` rounds to NEAREST, so a charge lands within half a credit of
  // true cost in either direction — except at the floor, where anything cheaper
  // than half a credit is lifted to 1 so no user-triggerable action is free.
  //
  // ⚠️ THE OLD VERSION OF THIS TEST ASSERTED WE NEVER UNDERCHARGE. That was a
  // property of ceil, not a policy, and keeping it while moving the peg would
  // have forced ceil back and with it a measured 7.16% overcharge. Being wrong by
  // under half a credit in the customer's favour is the correct direction.
  it("never misprices by more than half a credit, floor aside", () => {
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
      const offUsd = c.credits / CREDITS_PER_USD - c.usd;
      // At the floor the charge is 1 credit regardless, so only the non-floored
      // cases can be held to the half-credit bound.
      if (c.credits > 1) {
        expect(Math.abs(offUsd), c.label).toBeLessThanOrEqual(UNIT_USD / 2 + 1e-12);
      } else {
        expect(offUsd, c.label).toBeLessThan(UNIT_USD + 1e-12);
      }
    }
  });

  // ⚠️ THIS REPLACED "keeps the credit unit under the cheapest thing we sell",
  // WHICH IS NOW FALSE ON PURPOSE. Background removal is $0.002 against a $0.01
  // unit. The invariant that actually protects the bill is not about the cheapest
  // thing in the price list — it is about the things that carry the spend. Chat
  // and images are 88% of all COGS, so those are what the unit has to resolve.
  it("keeps the credit unit far under the things that carry the spend", () => {
    const CHAT_TURN_USD = 0.119; // measured, n=1,578 ledger rows
    const AD_IMAGE_USD = 0.096; // measured, n=731
    expect(UNIT_USD).toBeLessThanOrEqual(CHAT_TURN_USD / 10);
    expect(UNIT_USD).toBeLessThanOrEqual(AD_IMAGE_USD / 9);
  });

  // The floor is what stops a sub-cent, user-triggerable action from being free
  // and therefore loopable. Background removal is the live example.
  it("charges the floor rather than nothing for a sub-cent generation", () => {
    const cheapest = Math.min(...Object.values(GEN_COSTS_USD));
    expect(cheapest).toBeLessThan(UNIT_USD); // the condition that makes this matter
    for (const [slug, usd] of Object.entries(GEN_COSTS_USD)) {
      if (usd < UNIT_USD / 2) expect(creditsForGeneration(slug), slug).toBe(1);
    }
  });

  // Zero is reachable ONLY through the bundled allowlist, and only because a
  // parent action already billed. If this ever passes for an action a user can
  // press a button for, that action is free and loopable.
  it("allows zero only for bundled internal actions", () => {
    expect(usdToCredits(0.001)).toBe(1);
    expect(usdToCredits(0.001, { allowZero: true })).toBe(0);
    expect([...BUNDLED_ACTIONS].sort()).toEqual(["classify", "scrape", "titler"]);
  });

  // A cheaper model has to reach the user as fewer credits, or model choice is
  // theatre. The peg move narrowed where that holds, so this pins BOTH halves —
  // what still works and what stopped working — rather than only the good news.
  //
  // ⚠️ THE FAST TIER NO LONGER SEPARATES AT ALL. flash-lite vs 2.5-flash used to
  // differ at 20k/900 and 60k/2500; at a one-cent unit both bill the same. That
  // is accepted because fast-tier calls are the bundled ones that now bill zero
  // (see BUNDLED_ACTIONS), so no user was reading those credits. If the fast tier
  // becomes a user-facing choice, this failing expectation is the alarm.
  it("passes a cheaper PREMIUM model through as fewer credits", () => {
    // One realistic turn: big cached prefix plus tools, the shape runBlot sends.
    const turn = { inputTokens: 8000, outputTokens: 900, cacheReadTokens: 45000, cacheWriteTokens: 2000 };
    const c = (m) => creditsForLLM(m, turn);
    expect(c("claude-sonnet")).toBeLessThan(c("claude-opus"));
    expect(c("claude-opus")).toBeLessThan(c("gpt-5.2"));
    // Ordering is not enough — the gaps have to be readable, not one credit apart.
    expect(c("gpt-5.2") - c("claude-sonnet")).toBeGreaterThanOrEqual(5);
  });

  it("no longer separates the fast tier, which is why fast work is bundled", () => {
    const turn = { inputTokens: 8000, outputTokens: 900, cacheReadTokens: 45000, cacheWriteTokens: 2000 };
    expect(creditsForLLM("claude-haiku", turn)).toBe(creditsForLLM("gemini-3.1-flash-lite", turn));
  });

  it("bills at least one credit for any billable usage", () => {
    expect(usdToCredits(0.0000001)).toBe(1);
    expect(usdToCredits(0)).toBe(1);
  });
});

// Firecrawl bills per PAGE, and a landing-page read fetches two of them (phone
// and desktop). These went unbilled entirely until scrape metering landed, so
// the thing worth pinning is that the count of pages reaches the charge — a
// per-read flat fee would under-bill the two-viewport read by half.
describe("scrape pricing tracks pages fetched", () => {
  // ⚠️ AT A ONE-CENT UNIT THE PAGE COUNT NO LONGER REACHES THE CREDIT CHARGE, AND
  // THAT IS THE POINT OF BUNDLING RATHER THAN A REGRESSION. A page is $0.001, so
  // even a 7-page brand import is under a cent. `scrape` is in BUNDLED_ACTIONS, so
  // it bills zero and the page count reaches the LEDGER COST instead — which is
  // what /admin/cogs reconciles against the Firecrawl invoice. Asserting on
  // credits here would be asserting on a number that is deliberately always 0.
  it("carries the page count in the cost, which is what COGS reconciles", () => {
    expect(SCRAPE_COST_USD * 2).toBeCloseTo(0.002, 12); // the normal two-viewport read
    expect(SCRAPE_COST_USD * 7).toBeCloseTo(0.007, 12); // a brand import's worth
    expect(BUNDLED_ACTIONS.has("scrape")).toBe(true);
  });

  it("bills scrapes at zero credits, but only through the bundled flag", () => {
    // ⚠️ NOT ALWAYS ZERO. Rounding to nearest means a read crosses to 1 credit at
    // 5 pages ($0.005). A two-viewport landing read bills 0; a 7-page brand import
    // bills 1. Both are correct and both are bundled — the point of the flag is
    // that the FLOOR is lifted, not that the charge is forced to nothing.
    expect(creditsForScrape(2, { allowZero: true })).toBe(0);
    expect(creditsForScrape(7, { allowZero: true })).toBe(1);
    for (const pages of [1, 2, 3]) {
      expect(creditsForScrape(pages, { allowZero: true }), `${pages} pages`).toBe(0);
      // Without the flag the floor applies — a caller that forgets it overcharges
      // rather than gives work away, which is the safe way round to be wrong.
      expect(creditsForScrape(pages), `${pages} pages unflagged`).toBeGreaterThanOrEqual(1);
    }
  });
});

// Tavily bills per SEARCH, and an advanced search costs double a basic one. Like
// scrapes, these went unbilled entirely until search metering landed. The thing
// worth pinning is that DEPTH reaches the charge: every call site we have passes
// "advanced", so a flat per-search fee priced at basic would under-bill all of
// them by half.
describe("web search pricing tracks searches and depth", () => {
  it("charges double for an advanced search", () => {
    expect(tavilyCreditsFor(1, "basic")).toBe(1);
    expect(tavilyCreditsFor(1, "advanced")).toBe(2);
    expect(creditsForWebSearch(1, "advanced")).toBe(2 * creditsForWebSearch(1, "basic"));
  });

  it("charges per search, not per turn", () => {
    // The CPA cascade's two-pass fallback issues two searches in one call.
    expect(tavilyCreditsFor(2, "advanced")).toBe(4);
    expect(costUsdForWebSearch(2, "advanced")).toBeCloseTo(4 * TAVILY_USD_PER_CREDIT, 12);
  });

  // An unknown depth must guess the EXPENSIVE side. Guessing basic would silently
  // halve the bill on any depth Tavily adds later, and an undercharge is the one
  // that never shows up in a diff against the invoice.
  it("bills an unknown depth as advanced", () => {
    expect(tavilyCreditsFor(1, "turbo")).toBe(TAVILY_CREDITS_PER_SEARCH.advanced);
    expect(tavilyCreditsFor(1, undefined)).toBe(TAVILY_CREDITS_PER_SEARCH.advanced);
  });

  // One advanced search is $0.016 — 2 credits at the one-cent peg, clear of the
  // floor. ⚠️ Rounding means credits are NOT linear in searches down here: one
  // advanced search bills 2 (from 1.6) but two bill 3 (from 3.2). The COST stays
  // exactly linear, and cost is what COGS reconciles, so this is a rounding
  // artifact rather than a pricing bug. Pinned so nobody "fixes" it into ceil.
  it("prices one advanced search near its real cost", () => {
    expect(costUsdForWebSearch(1, "advanced")).toBeCloseTo(0.016, 12);
    expect(creditsForWebSearch(1, "advanced")).toBe(2);
    expect(creditsForWebSearch(2, "advanced")).toBe(3);
    expect(costUsdForWebSearch(2, "advanced")).toBeCloseTo(2 * costUsdForWebSearch(1, "advanced"), 12);
  });

  it("never misprices a search by more than half a credit, floor aside", () => {
    for (const searches of [1, 2, 5]) {
      for (const depth of ["basic", "advanced"]) {
        const credits = creditsForWebSearch(searches, depth);
        const offUsd = credits / CREDITS_PER_USD - costUsdForWebSearch(searches, depth);
        if (credits > 1) expect(Math.abs(offUsd), `${searches} ${depth}`).toBeLessThanOrEqual(UNIT_USD / 2 + 1e-12);
        else expect(offUsd, `${searches} ${depth}`).toBeLessThan(UNIT_USD + 1e-12);
      }
    }
  });
});

describe("plan economics survive the rescale", () => {
  // Credits are DERIVED from COGS, so credits/CREDITS_PER_USD is the real dollar
  // cost of a fully-consumed plan. Markup is therefore a property of the plan
  // price and must not move when the unit does.
  // ⚠️ THIS FLOOR WAS 3x AND THE OPT-OUT AGENT ENDED IT ON 2026-09-24. Not a decision
  // to accept thinner margins — an arithmetic consequence worth reading before anyone
  // "restores" it.
  //
  // Markup here is measured at FULL CONSUMPTION: price over the COGS of every granted
  // credit. Until now full consumption was hypothetical (of seven real first weeks, six
  // spent under 310 credits), so 3x was a floor that never bound on anybody.
  //
  // A live campaign now carries a daily agent, so a grant has to be large enough to RUN
  // the product rather than large enough to cover what people happened to use. Six
  // managed campaigns cost ~$77/month of real COGS. Three times that is $231, so there
  // is no arrangement that sells six managed campaigns at $179 and clears a 3x
  // full-consumption markup. Light landed at 2.3x, Pro at 1.8x (2.7x and 2.5x since
  // the 2026-10-05 repricing).
  //
  // What the floor still guards is the thing it was really for: never selling near cost.
  // The margin question moved to cases that actually happen — see planCapacity, where
  // the quoted month is what the card promises and is the number to watch.
  it("never sells a paid plan near its own COGS", () => {
    for (const id of PAID_PLAN_IDS) {
      const plan = PLANS[id];
      expect(plan.priceUsd / (plan.credits / CREDITS_PER_USD), `${id} markup`).toBeGreaterThanOrEqual(1.5);
    }
  });

  // Pinned, so a grant or price change has to come HERE and say so rather than drifting.
  // 2026-10-05 repricing: Light $59 / 2,200, Pro $149 / 6,000 (was 2.26x / 1.75x).
  it("prices each plan at the markup the repricing chose", () => {
    const markup = (id) => PLANS[id].priceUsd / (PLANS[id].credits / CREDITS_PER_USD);
    expect(markup("light")).toBeCloseTo(2.682, 2);
    expect(markup("pro")).toBeCloseTo(2.483, 2);
  });

  it("prices top-ups above the best subscription rate, so subscribing still wins", () => {
    const bestSubRate = Math.min(...PAID_PLAN_IDS.map((id) => PLANS[id].priceUsd / PLANS[id].credits));
    expect(TOPUP_PER_CREDIT_USD).toBeGreaterThan(bestSubRate);
  });

  it("buys the advertised credits at each top-up preset", () => {
    expect(creditsForTopupUsd(5)).toBe(100);
    expect(creditsForTopupUsd(20)).toBe(400);
    expect(creditsForTopupUsd(50)).toBe(1000);
  });

  // The peg is the number every figure in this file hangs off. Pin it so a change
  // arrives here, naming itself, instead of as a scatter of unrelated failures.
  it("pegs one credit at one cent of our cost", () => {
    expect(CREDITS_PER_USD).toBe(100);
    expect(UNIT_USD).toBeCloseTo(0.01, 12);
  });

  it("orders paid plans by increasing credits", () => {
    const credits = PAID_PLAN_IDS.map((id) => PLANS[id].credits);
    expect([...credits].sort((a, b) => a - b)).toEqual(credits);
  });
});

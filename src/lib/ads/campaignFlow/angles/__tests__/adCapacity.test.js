/**
 * How many ads the budget can read, for the step that decides how many to write.
 *
 * ⚠️ THE DOGFOOD THIS EXISTS FOR (conv 80ca628e, 2026-09-21): $50 a day, six ads, against
 * a category estimate of $94 a lead. That is $8.33 a day per ad — each one would need
 * eleven days to produce a single result, so nothing in the set could have been read and
 * the whole thing only looked like a test. The angles step had no budget at all, on
 * purpose, from back when the ad count was decided elsewhere.
 */
import { describe, it, expect } from "vitest";
import { deriveAdCapacity } from "../adCapacity";

const leads = (over = {}) => ({
  intake: {
    daily_budget_cents: 5000, currency: "USD", goal: "free signups",
    objective: null, stated_cost_per_result_cents: null, ...(over.intake || {}),
  },
  sections: {
    economics: "economics" in over ? over.economics : {
      priced: true, leads_likely: true,
      options: [{ priced: true, objective: "LEADS", result_noun: "lead", projected: { cents: 9400 } }],
    },
  },
});

describe("sizing the set to the budget", () => {
  it("reads the dogfood at two ads, not six", () => {
    const c = deriveAdCapacity(leads());
    expect(c.max_ads).toBe(2);
    expect(c.confidence).toBe("tight");
  });

  /**
   * ⚠️ THE ARITHMETIC THE OWNER CAN CHECK, WITHOUT THE COST PER RESULT. Blot repeats this
   * sentence more or less as it stands, so a bare count would read as arbitrary — but the
   * first draft read "against an estimated $94 a lead", which put the pricing table's
   * headline number into the one block this step can see while the brief told it not to
   * mention what a result costs. What survives is their budget, the count, and the spend
   * each ad gets: all three checkable, none of them the handoff's to give away.
   */
  it("carries arithmetic the owner can check, and never the cost per result", () => {
    const { sentence } = deriveAdCapacity(leads());
    expect(sentence).toContain("$50 a day realistically funds about 2 ads");
    expect(sentence).toContain("about $175 over a week");
    expect(sentence).toContain("even 2 is tight");
    expect(sentence).not.toContain("$94");
    expect(sentence).not.toContain("$235");
  });

  it("scales up for a budget that can carry a real set", () => {
    const c = deriveAdCapacity({
      intake: { daily_budget_cents: 30000, currency: "USD", objective: "SALES" },
      sections: { economics: { priced: true, options: [{ priced: true, objective: "SALES", result_noun: "sale", projected: { cents: 4000 } }] } },
    });
    expect(c.max_ads).toBe(8);
    expect(c.confidence).toBe("high");
    expect(c.sentence).toContain("enough to tell them apart");
    expect(c.sentence).not.toContain("$40");
  });

  // A cost the owner measured themselves beats a category estimate as the input, because
  // it is the rate results will actually arrive at on THIS account.
  it("prefers the cost the owner actually reported", () => {
    const c = deriveAdCapacity(leads({ intake: { stated_cost_per_result_cents: 2000 } }));
    // Their own $20 sizes a bigger set than the $94 estimate does — and still isn't said.
    expect(c.max_ads).toBe(5);
    expect(c.sentence).not.toContain("$20");
  });

  /**
   * ⚠️ BREAK-EVEN IS NOT THE INPUT. What a result can AFFORD to cost is a ceiling on
   * price; readability depends on what it will actually cost, because that is the rate
   * results arrive at. Sizing on break-even ($13 a lead here) would have said 5 ads on
   * the very budget that cannot read 2.
   */
  it("sizes on the projected cost, not on what the product could afford", () => {
    expect(deriveAdCapacity(leads()).max_ads).toBe(2);
    expect(deriveAdCapacity(leads({
      economics: { priced: true, leads_likely: true, options: [{ priced: true, objective: "LEADS", result_noun: "lead", projected: { cents: 1300 } }] },
    })).max_ads).toBe(5);
  });

  // A lead is not a sale and the two costs are not interchangeable, so the wrong option
  // sizes the whole set wrong.
  it("prices against the result this campaign would actually buy", () => {
    const both = {
      priced: true, leads_likely: true,
      options: [
        { priced: true, objective: "SALES", result_noun: "sale", projected: { cents: 1000 } },
        { priced: true, objective: "LEADS", result_noun: "lead", projected: { cents: 9400 } },
      ],
    };
    // A $94 lead reads 2 ads; a $10 sale reads 5. The noun surfaces only as the thing an
    // ad would be short OF, never as a price.
    expect(deriveAdCapacity(leads({ economics: both })).max_ads).toBe(2);
    expect(deriveAdCapacity(leads({ economics: both })).sentence).toContain("short of a single lead");
    expect(deriveAdCapacity(leads({ economics: both, intake: { objective: "SALES" } })).max_ads).toBe(5);
  });
});

describe("when it will not assert a ceiling", () => {
  // Nothing measured yet: it falls back to a rough floor of spend per ad and says so,
  // rather than dressing a guess as arithmetic.
  it("says a budget-only figure is a starting point, not a measured ceiling", () => {
    const c = deriveAdCapacity(leads({ economics: null }));
    expect(c.max_ads).toBe(5);
    expect(c.confidence).toBe("estimated");
    expect(c.sentence).toContain("Nothing has measured what a result costs");
  });

  // Renders nothing rather than a number nobody can stand behind.
  it("returns nothing when there is no budget to size against", () => {
    expect(deriveAdCapacity(leads({ intake: { daily_budget_cents: null } }))).toBeNull();
    expect(deriveAdCapacity(null)).toBeNull();
  });
});

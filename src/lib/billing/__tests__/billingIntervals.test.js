import { describe, it, expect } from "vitest";
import {
  PLANS,
  PAID_PLAN_IDS,
  SEMIANNUAL_MONTHS,
  MIN_SEMIANNUAL_SAVINGS_PCT,
  priceOptionFor,
  planForStripePrice,
  intervalForStripePrice,
  nextCreditCycleEnd,
  creditsMultipleVsBase,
  creditsMultipleLabel,
  canPurchaseCredits,
  CREDITS_PER_USD,
} from "../creditConfig";
import { describePrice } from "../priceDisplay";
import { planCapacity, capacityCreditCost } from "../planCapacity";
import { PRICING_V2 } from "@/content/landing-v2";

describe("semi-annual pricing", () => {
  it("never advertises a bigger discount than it gives", () => {
    for (const id of PAID_PLAN_IDS) {
      const opt = priceOptionFor(id, "semiannual");
      const realPct = ((opt.listUsd - opt.chargeUsd) / opt.listUsd) * 100;
      // Floored, so the badge always understates — the only safe direction to be
      // wrong on a public price claim.
      expect(opt.savingsPct, id).toBeLessThanOrEqual(realPct);
      expect(opt.savingsPct, id).toBeGreaterThan(realPct - 1);
    }
  });

  // The toggle promises "more than N% off" using the SMALLEST saving, so the
  // claim has to hold for whichever plan the user then picks.
  it("holds the toggle's claim for every plan", () => {
    for (const id of PAID_PLAN_IDS) {
      expect(priceOptionFor(id, "semiannual").savingsPct, id).toBeGreaterThanOrEqual(
        MIN_SEMIANNUAL_SAVINGS_PCT,
      );
    }
    expect(MIN_SEMIANNUAL_SAVINGS_PCT).toBeGreaterThanOrEqual(15);
  });

  it("is cheaper per month than monthly, and charges the full term upfront", () => {
    for (const id of PAID_PLAN_IDS) {
      const monthly = priceOptionFor(id, "monthly");
      const semi = priceOptionFor(id, "semiannual");
      expect(semi.perMonthUsd, id).toBeLessThan(monthly.perMonthUsd);
      expect(semi.listUsd, id).toBe(monthly.chargeUsd * SEMIANNUAL_MONTHS);
      expect(semi.months, id).toBe(SEMIANNUAL_MONTHS);
    }
  });

  // The rounded headline is a price claim. Rounding it DOWN would quote a number
  // lower than what Stripe actually charges.
  it("never displays a per-month headline below the real per-month cost", () => {
    for (const id of PAID_PLAN_IDS) {
      for (const iv of ["monthly", "semiannual"]) {
        const opt = priceOptionFor(id, iv);
        const shown = Number(describePrice(opt).headline.replace(/[$,]/g, ""));
        expect(shown, `${id}/${iv}`).toBeGreaterThanOrEqual(opt.perMonthUsd);
      }
    }
  });

  // The headline is per-month on BOTH intervals, so the term line is the only
  // place a semi-annual buyer sees the amount that leaves their account. If it
  // stops naming the real charge, the card is quoting $50 for a $299 debit.
  it("states the full term charge on the semi-annual term line", () => {
    for (const id of PAID_PLAN_IDS) {
      const semi = priceOptionFor(id, "semiannual");
      const { termLabel } = describePrice(semi);
      expect(termLabel, id).toContain(`$${semi.chargeUsd}`);
      expect(termLabel, id).toContain(`every ${SEMIANNUAL_MONTHS} months`);
      expect(termLabel, id).toContain(`$${semi.savingsUsd}`);
    }
    // Monthly has no term to state — the headline already IS the charge.
    expect(describePrice(priceOptionFor(PAID_PLAN_IDS[0], "monthly")).termLabel).toBeNull();
  });

  // Even at the discounted rate, a user who burns EVERY credit must still cost
  // less than they pay. This is the floor the plan can never drop through.
  // ⚠️ THE MULTIPLE HERE WAS 2x AND CAME DOWN WITH THE 3x MONTHLY FLOOR — same cause,
  // see creditPeg.test.js. Semi-annual is the THINNEST point in the whole system,
  // because the term discount compounds on top of a grant that now has to cover an
  // always-on agent: Light 1.9x and Pro 1.5x at full consumption.
  //
  // ⚠️ SO THIS IS THE FIRST LEVER TO PULL IF MARGIN NEEDS ROOM. Trimming the 15-16%
  // term discount costs less than raising a headline price, and it only touches the
  // buyers already committing for six months.
  it("stays clear of cost at the discounted rate", () => {
    for (const id of PAID_PLAN_IDS) {
      const cogsPerMonth = PLANS[id].monthlyGrant / CREDITS_PER_USD;
      expect(priceOptionFor(id, "semiannual").perMonthUsd, id).toBeGreaterThan(cogsPerMonth * 1.4);
    }
  });

  it("has no option for the free plan", () => {
    expect(priceOptionFor("free", "monthly")).toBeNull();
    expect(priceOptionFor("nonsense", "semiannual")).toBeNull();
  });
});

// The pricing card prints these counts as what a month covers. They are public
// claims about work the plan can actually pay for, so the thing that must never
// break is that all of them fit inside ONE month's credits TOGETHER — the bug
// the old hardcoded copy had, where 240 ad images alone outran the grant.
describe("what a month of credits buys", () => {
  // The card fills {n} POSITIONALLY from planCapacity, so a line added to the
  // copy without a matching count prints a confident "About 0 …". Cheap to get
  // wrong, invisible in review, and it ships to the pricing page.
  it("has exactly one derived count for every volume line on the card", () => {
    const units = Object.keys(planCapacity(PAID_PLAN_IDS[0]));
    expect(PRICING_V2.volume).toHaveLength(units.length);
    for (const line of PRICING_V2.volume) expect(line).toContain("{n}");
  });

  it("fits every claim on the card inside one month's credits, together", () => {
    for (const id of PAID_PLAN_IDS) {
      expect(capacityCreditCost(id), id).toBeLessThanOrEqual(PLANS[id].monthlyGrant);
    }
  });

  // Headroom, not a coincidence: a card quoting 100% of the grant would leave a
  // user dry mid-month. The bound here is deliberately loose because the real
  // safety margin isn't in this total — it's in the unit costs, which are
  // budgeted well above measured usage (an analysis is billed at 200 against 33
  // measured, a campaign at the p75 rather than the p50).
  it("leaves the month some slack", () => {
    for (const id of PAID_PLAN_IDS) {
      const used = capacityCreditCost(id) / PLANS[id].monthlyGrant;
      expect(used, id).toBeLessThan(0.97);
      // Not so conservative the card undersells what the plan really does.
      expect(used, id).toBeGreaterThan(0.7);
    }
  });

  it("scales with the plan, so the dearer plan never claims less", () => {
    const light = planCapacity(PAID_PLAN_IDS[0]);
    for (const id of PAID_PLAN_IDS.slice(1)) {
      const cap = planCapacity(id);
      for (const unit of Object.keys(light)) {
        expect(cap[unit], `${id}/${unit}`).toBeGreaterThan(light[unit]);
      }
    }
  });

  it("never prints a zero on a paid plan", () => {
    for (const id of PAID_PLAN_IDS) {
      for (const [unit, n] of Object.entries(planCapacity(id))) {
        expect(n, `${id}/${unit}`).toBeGreaterThan(0);
      }
    }
  });

  it("has nothing to claim for a plan with no monthly credits", () => {
    expect(planCapacity("free")).toBeNull();
    expect(planCapacity("nonsense")).toBeNull();
    expect(capacityCreditCost("free")).toBe(0);
  });
});

// The pill on the Pro card states this multiple to the public, so it has to be
// derived from the plan table and understated — never a number we picked.
describe("the credits multiple on the featured plan", () => {
  it("never claims more credits than the plan actually grants", () => {
    for (const id of PAID_PLAN_IDS.slice(1)) {
      const claimed = creditsMultipleVsBase(id);
      const real = PLANS[id].monthlyGrant / PLANS[PAID_PLAN_IDS[0]].monthlyGrant;
      expect(claimed, id).toBeLessThanOrEqual(real);
      expect(claimed, id).toBeGreaterThan(real - 0.1); // floored to 1dp, not further
    }
  });

  // A pill reading "1x the credits" is worse than no pill, and a multiple below 1
  // would mean the plan we push grants less than the one we don't.
  it("is worth showing at all", () => {
    for (const id of PAID_PLAN_IDS.slice(1)) {
      expect(creditsMultipleVsBase(id), id).toBeGreaterThan(1);
    }
  });

  // The pill is a VOLUME claim and the card prints both prices, so the reader can
  // check it. What must never happen is the pricier plan granting fewer credits
  // per dollar than the one it's compared to — then the pill would be steering
  // people to the worse buy.
  it("never points at a plan that is worse value per dollar", () => {
    const perDollar = (id) => PLANS[id].monthlyGrant / PLANS[id].priceUsd;
    for (const id of PAID_PLAN_IDS.slice(1)) {
      expect(perDollar(id), id).toBeGreaterThan(perDollar(PAID_PLAN_IDS[0]));
    }
  });

  it("has nothing to say about the base plan", () => {
    expect(creditsMultipleVsBase(PAID_PLAN_IDS[0])).toBeNull();
    expect(creditsMultipleVsBase("free")).toBeNull();
    expect(creditsMultipleVsBase("nonsense")).toBeNull();
  });
});

// Top-ups are a subscriber lever, not a way in — a free user who trickles $5
// top-ups instead of subscribing caps their own value at a fraction of a plan.
describe("who may buy credits", () => {
  const can = (plan, subscriptionStatus) => canPurchaseCredits({ plan, subscriptionStatus });

  it("lets any live subscriber top up", () => {
    for (const id of PAID_PLAN_IDS) {
      expect(can(id, "active"), id).toBe(true);
      // Canceling has paid through the period end; past_due is mid-retry, not gone.
      expect(can(id, "canceling"), id).toBe(true);
      expect(can(id, "past_due"), id).toBe(true);
    }
  });

  it("turns away everyone without a live subscription", () => {
    expect(can("free", "inactive")).toBe(false);
    expect(can("free", "active")).toBe(false); // free is never a paying plan
    expect(can("pro", "canceled")).toBe(false); // lapsed — resubscribe, don't trickle
    expect(can("pro", "inactive")).toBe(false);
    expect(can("pro", undefined)).toBe(false);
    expect(can(undefined, "active")).toBe(false);
    expect(canPurchaseCredits()).toBe(false); // no argument at all
  });

  // The gate is on the PURCHASE only. Credits already earned (referral,
  // testimonial) or left over from a lapsed plan must stay spendable — this
  // predicate is never consulted on the debit path, and these cases document why
  // a future refactor must not start consulting it there.
  it("is not a statement about spending", () => {
    expect(can("free", "canceled")).toBe(false);
    expect(can("light", "active")).toBe(true);
  });
});

// "More than double the value" is a public claim, so the wording has to track the
// real ratio. The thresholds are strict: at EXACTLY 2x the honest word is
// "double", and "more than double" would overstate by a hair.
describe("wording the multiple", () => {
  const base = PLANS[PAID_PLAN_IDS[0]].monthlyGrant;
  const withGrant = (grant, fn) => {
    const id = PAID_PLAN_IDS[1];
    const saved = PLANS[id].monthlyGrant;
    PLANS[id].monthlyGrant = grant;
    try { return fn(creditsMultipleLabel(id)); } finally { PLANS[id].monthlyGrant = saved; }
  };

  it("says what the shipped plans actually are", () => {
    expect(creditsMultipleLabel(PAID_PLAN_IDS[1])).toBe("More than double the value");
  });

  it("never rounds up into a bigger word", () => {
    withGrant(base * 2, (l) => expect(l).toBe("Double the value"));
    withGrant(base * 3, (l) => expect(l).toBe("Triple the value"));
    // Just shy of the next word up — must not claim it.
    withGrant(Math.floor(base * 2.99), (l) => expect(l).toBe("More than double the value"));
    withGrant(Math.floor(base * 1.99), (l) => expect(l).toBe("1.9x the value"));
  });

  it("says nothing when there is nothing to claim", () => {
    withGrant(base, (l) => expect(l).toBeNull());
    withGrant(Math.floor(base * 0.5), (l) => expect(l).toBeNull());
    expect(creditsMultipleLabel(PAID_PLAN_IDS[0])).toBeNull();
  });
});

describe("mapping a Stripe price back to a plan", () => {
  // The webhook resolves plan + interval from the price id. If the semi-annual
  // price didn't map, a semi-annual invoice would silently fall through to the
  // "pro" default and grant the wrong plan's credits.
  it("resolves both intervals of every plan", () => {
    for (const id of PAID_PLAN_IDS) {
      const monthly = `price_test_${id}_monthly`;
      const semi = `price_test_${id}_semi`;
      const saved = { m: PLANS[id].stripePriceId, s: PLANS[id].semiAnnual.stripePriceId };
      PLANS[id].stripePriceId = monthly;
      PLANS[id].semiAnnual.stripePriceId = semi;
      try {
        expect(planForStripePrice(monthly)).toBe(id);
        expect(planForStripePrice(semi)).toBe(id);
        expect(intervalForStripePrice(monthly)).toBe("monthly");
        expect(intervalForStripePrice(semi)).toBe("semiannual");
      } finally {
        PLANS[id].stripePriceId = saved.m;
        PLANS[id].semiAnnual.stripePriceId = saved.s;
      }
    }
  });

  it("returns null for an unknown price", () => {
    expect(planForStripePrice("price_nope")).toBeNull();
    expect(intervalForStripePrice("price_nope")).toBeNull();
    expect(planForStripePrice(null)).toBeNull();
  });
});

describe("the credit cycle clock", () => {
  const cycle = (iso) => nextCreditCycleEnd(new Date(iso)).toISOString();

  it("advances one calendar month", () => {
    expect(cycle("2026-08-06T12:00:00.000Z")).toBe("2026-09-06T12:00:00.000Z");
    expect(cycle("2026-12-15T00:00:00.000Z")).toBe("2027-01-15T00:00:00.000Z");
  });

  // setMonth(m + 1) on Jan 31 rolls over to Mar 3. Left unclamped, a semi-annual
  // subscriber would gain a free extra cycle every time a short month came round.
  it("clamps a day that the next month does not have", () => {
    expect(cycle("2026-01-31T00:00:00.000Z")).toBe("2026-02-28T00:00:00.000Z");
    expect(cycle("2028-01-31T00:00:00.000Z")).toBe("2028-02-29T00:00:00.000Z"); // leap year
    expect(cycle("2026-03-31T00:00:00.000Z")).toBe("2026-04-30T00:00:00.000Z");
  });

  it("always moves strictly forward", () => {
    let d = new Date("2026-01-31T09:30:00.000Z");
    for (let i = 0; i < 24; i++) {
      const next = nextCreditCycleEnd(d);
      expect(next.getTime()).toBeGreaterThan(d.getTime());
      d = next;
    }
  });

  // Six drips must land inside the six months the user paid for — never spilling
  // past the term, which would let the cron grant a seventh.
  it("fits six cycles inside a six-month term", () => {
    const start = new Date("2026-08-06T00:00:00.000Z");
    let d = start;
    for (let i = 0; i < SEMIANNUAL_MONTHS; i++) d = nextCreditCycleEnd(d);
    const termEnd = new Date("2027-02-06T00:00:00.000Z");
    expect(d.getTime()).toBe(termEnd.getTime());
  });

  it("returns null for an unusable date", () => {
    expect(nextCreditCycleEnd("not a date")).toBeNull();
  });
});

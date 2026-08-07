import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PLANS } from "../creditConfig";
import { resolvePlanChange, immediateChangeParams } from "../planChange";

// The real price ids come from env vars that aren't loaded under vitest, and the
// resolver maps a Stripe price id back to plan+interval — so without stand-ins
// every lookup misses and silently reads as monthly. Stub them for these tests.
const ID = {
  light: { monthly: "price_light_m", semiannual: "price_light_6" },
  pro: { monthly: "price_pro_m", semiannual: "price_pro_6" },
};
let saved;
beforeAll(() => {
  saved = {
    light: { m: PLANS.light.stripePriceId, s: PLANS.light.semiAnnual.stripePriceId },
    pro: { m: PLANS.pro.stripePriceId, s: PLANS.pro.semiAnnual.stripePriceId },
  };
  PLANS.light.stripePriceId = ID.light.monthly;
  PLANS.light.semiAnnual.stripePriceId = ID.light.semiannual;
  PLANS.pro.stripePriceId = ID.pro.monthly;
  PLANS.pro.semiAnnual.stripePriceId = ID.pro.semiannual;
});
afterAll(() => {
  PLANS.light.stripePriceId = saved.light.m;
  PLANS.light.semiAnnual.stripePriceId = saved.light.s;
  PLANS.pro.stripePriceId = saved.pro.m;
  PLANS.pro.semiAnnual.stripePriceId = saved.pro.s;
});

// A retrieved Stripe subscription, reduced to what the resolver reads.
const subOn = (planId, interval) => ({
  items: {
    data: [
      {
        id: "si_test",
        price: {
          id: ID[planId][interval === "semiannual" ? "semiannual" : "monthly"],
        },
      },
    ],
  },
  metadata: {},
});

const change = (from, fromInterval, targetPlan, targetInterval) =>
  resolvePlanChange({
    sub: subOn(from, fromInterval),
    currentPlan: from,
    targetPlan,
    targetInterval,
  });

describe("which changes happen NOW vs at period end", () => {
  it("charges immediately for more commitment", () => {
    expect(change("light", "monthly", "pro", undefined).immediate).toBe(true); // tier up
    expect(change("pro", "monthly", undefined, "semiannual").immediate).toBe(true); // longer term
    expect(change("light", "monthly", "pro", "semiannual").immediate).toBe(true); // both up
  });

  it("waits for period end on less commitment", () => {
    expect(change("pro", "monthly", "light", undefined).immediate).toBe(false); // tier down
    expect(change("pro", "semiannual", undefined, "monthly").immediate).toBe(false); // shorter term
  });

  // The money-losing mistake this guards: charging someone on the spot for a
  // change that is partly a step DOWN. A tier drop is a downgrade however the
  // interval moves, so tier must decide first.
  it("treats a tier drop as a downgrade even when the interval lengthens", () => {
    const c = change("pro", "monthly", "light", "semiannual");
    expect(c.immediate).toBe(false);
    expect(c.plan).toBe("light");
    expect(c.interval).toBe("semiannual");
  });

  it("keeps whatever the caller didn't ask to change", () => {
    // A bi-annual subscriber changing tier stays bi-annual. Re-billing them
    // monthly would refund most of the term they prepaid.
    expect(change("light", "semiannual", "pro", undefined).interval).toBe("semiannual");
    // And a tier-less interval switch keeps the tier.
    expect(change("pro", "monthly", undefined, "semiannual").plan).toBe("pro");
  });

  it("recognises a no-op", () => {
    expect(change("pro", "monthly", "pro", "monthly").unchanged).toBe(true);
    expect(change("pro", "monthly", undefined, undefined).unchanged).toBe(true);
    expect(change("pro", "monthly", "light", undefined).unchanged).toBe(false);
  });

  it("resolves the price for the resulting plan AND interval", () => {
    expect(change("light", "monthly", "pro", "semiannual").priceId).toBe(ID.pro.semiannual);
    expect(change("pro", "semiannual", "light", "monthly").priceId).toBe(ID.light.monthly);
  });
});

describe("the Stripe params for an immediate change", () => {
  // Without the anchor reset Stripe keeps the subscription's original
  // anniversary and prorates the new price into whatever is left before the next
  // point on that grid — monthly → bi-annual bought a FOUR month first term.
  it("restarts the billing clock when the interval moves", () => {
    const c = change("pro", "monthly", undefined, "semiannual");
    expect(c.intervalChanging).toBe(true);
    expect(immediateChangeParams(c).billing_cycle_anchor).toBe("now");
  });

  // ...but NOT on a same-interval tier upgrade, where resetting would end the
  // month the user already paid for and bill a fresh full one on the spot.
  it("leaves the billing clock alone on a same-interval tier upgrade", () => {
    const c = change("light", "monthly", "pro", undefined);
    expect(c.intervalChanging).toBe(false);
    expect(immediateChangeParams(c)).not.toHaveProperty("billing_cycle_anchor");
  });

  it("always invoices the proration, against the right item", () => {
    const params = immediateChangeParams(change("light", "monthly", "pro", undefined));
    expect(params.proration_behavior).toBe("always_invoice");
    expect(params.items[0].id).toBe("si_test");
    expect(params.items[0].price).toBe(ID.pro.monthly);
  });
});

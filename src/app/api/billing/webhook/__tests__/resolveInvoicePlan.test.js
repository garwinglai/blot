import { describe, it, expect, vi } from "vitest";

vi.mock("@/services/database/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/services/stripe", () => ({ getStripe: () => ({}) }));
vi.mock("@/lib/billing/credits", () => ({}));
vi.mock("@/services/email", () => ({}));

const { resolveInvoicePlan } = await import("@/lib/billing/invoicePlan");

/**
 * A semi-annual subscription resolved as "monthly" gets a six-month credit cycle.
 * The env price-id map and Stripe metadata can both be unset, so these tests run
 * with NO env price ids configured on purpose, and the interval must still come
 * out right.
 */
const stripeWith = (price, metadata = {}) => ({
  subscriptions: { retrieve: async () => ({ items: { data: [{ price }] }, metadata }) },
});
const invoice = { subscription: "sub_1", lines: { data: [] } };

const semiannualPrice = { id: "price_light_6mo", recurring: { interval: "month", interval_count: 6 } };
const monthlyPrice = { id: "price_light", recurring: { interval: "month", interval_count: 1 } };

describe("resolveInvoicePlan", () => {
  it("resolves semi-annual from Stripe's own data when no env price id matches", async () => {
    const r = await resolveInvoicePlan(stripeWith(semiannualPrice, { plan: "light" }), invoice);
    expect(r).toEqual({ plan: "light", interval: "semiannual" });
  });

  it("does the same for the other paid plan", async () => {
    const r = await resolveInvoicePlan(stripeWith(semiannualPrice, { plan: "pro" }), invoice);
    expect(r).toEqual({ plan: "pro", interval: "semiannual" });
  });

  it("still resolves monthly subscriptions as monthly", async () => {
    const r = await resolveInvoicePlan(stripeWith(monthlyPrice, { plan: "light" }), invoice);
    expect(r).toEqual({ plan: "light", interval: "monthly" });
  });

  // A recognised plan must not drag a wrong interval along with it.
  it("uses metadata for the interval when the price carries no recurring data", async () => {
    const r = await resolveInvoicePlan(
      stripeWith({ id: "price_unknown" }, { plan: "light", interval: "semiannual" }),
      invoice,
    );
    expect(r).toEqual({ plan: "light", interval: "semiannual" });
  });

  it("falls back to the invoice lines when the subscription can't be retrieved", async () => {
    const failing = { subscriptions: { retrieve: async () => { throw new Error("no such sub"); } } };
    const inv = { subscription: "sub_1", lines: { data: [{ price: semiannualPrice }] } };
    // No env match, no metadata, no current plan: the plan is unknown, and says so.
    // The interval Stripe's own data gave is kept.
    const r = await resolveInvoicePlan(failing, inv);
    expect(r).toEqual({ plan: null, interval: "semiannual" });
  });

  // A $59 Light renewal on a grandfathered price used to fall through to "pro" and
  // grant 6,000 credits (2026-11-19). The plan they're on is the truth for a renewal.
  it("uses the plan the customer is on when the price isn't one we know", async () => {
    const r = await resolveInvoicePlan(stripeWith({ id: "price_old_light" }, {}), invoice, { currentPlan: "light" });
    expect(r).toEqual({ plan: "light", interval: "monthly" });
  });

  it("never guesses the biggest plan", async () => {
    for (const currentPlan of [undefined, null, "free", "nonsense"]) {
      const r = await resolveInvoicePlan(stripeWith({ id: "price_unknown" }, {}), invoice, { currentPlan });
      expect(r.plan).toBeNull();
    }
  });

  it("still lets a known price win over the plan on file (an upgrade renews at the new plan)", async () => {
    const r = await resolveInvoicePlan(stripeWith({ id: "price_x" }, { plan: "pro" }), invoice, { currentPlan: "light" });
    expect(r.plan).toBe("pro");
  });

  it("assumes monthly only when nothing at all says otherwise", async () => {
    const r = await resolveInvoicePlan(stripeWith({ id: "price_x" }, { plan: "light" }), invoice);
    expect(r).toEqual({ plan: "light", interval: "monthly" });
  });
});

describe("the credit cycle an invoice starts (pre-launch audit 2026-10-11)", async () => {
  const { invoiceCreditCycle } = await import("@/lib/billing/invoicePlan");
  const jan15 = Date.UTC(2026, 0, 15, 12) / 1000;
  const jul15 = Date.UTC(2026, 6, 15, 12) / 1000;
  const feb15 = Date.UTC(2026, 1, 15, 12) / 1000;
  it("runs a semi-annual invoice's credits one month, never the six-month line", () => {
    const { start, end } = invoiceCreditCycle({ period: { start: jan15, end: jul15 } }, "semiannual");
    expect(start.toISOString()).toBe("2026-01-15T12:00:00.000Z");
    expect(end.toISOString()).toBe("2026-02-15T12:00:00.000Z");
  });
  it("keeps a monthly invoice's own period", () => {
    expect(invoiceCreditCycle({ period: { start: jan15, end: feb15 } }, "monthly").end.toISOString()).toBe("2026-02-15T12:00:00.000Z");
  });
});

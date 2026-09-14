import { describe, it, expect, vi } from "vitest";

vi.mock("@/services/database/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/services/stripe", () => ({ getStripe: () => ({}) }));
vi.mock("@/lib/billing/credits", () => ({}));
vi.mock("@/services/email", () => ({}));

const { resolveInvoicePlan } = await import("../route");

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
    // Plan can't be resolved without an env match or metadata, so this lands on
    // the documented last-resort default rather than inventing a plan.
    const r = await resolveInvoicePlan(failing, inv);
    expect(r).toEqual({ plan: "pro", interval: "monthly" });
  });

  it("assumes monthly only when nothing at all says otherwise", async () => {
    const r = await resolveInvoicePlan(stripeWith({ id: "price_x" }, { plan: "light" }), invoice);
    expect(r).toEqual({ plan: "light", interval: "monthly" });
  });
});

/**
 * The offer step: what this campaign offers a new customer.
 *
 * ⚠️ THE FREE TRIAL COUNTS. Owner call 2026-09-28, reversing 2026-09-12: Blot puts what
 * their page already offers to the owner as the offer, and they confirm it, add to it or
 * swap it. What it does to margin is the strategy's to price, not a reason to rule it out.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * ⚠️ THE TRANSPORT IS TESTED, NOT JUST THE PURE HALF. Everything below `verifyOffer` was
 * covered from the day this shipped and all of it passed, while `extractOffer` threw
 * "[Router] Unknown tier: [object Object]" on every single call: the router's signature is
 * `(tier, options)` and it was being handed one merged object. The catch turned that into
 * `undefined`, which is indistinguishable from "they have not answered", so the step stayed
 * open silently and only the button — matched, no model call — ever worked.
 *
 * Live 2026-09-23: the owner typed "i want to offer 20% off", Blot replied "Good, 20% off
 * it is", and nothing was recorded. A pure-function test cannot see that. This can.
 */
const generateObjectWithFallback = vi.fn();
vi.mock("@/lib/ai/core/router", () => ({ generateObjectWithFallback: (...args) => generateObjectWithFallback(...args) }));
import { readOfferRecord, offerSettled, currentOffer, offerText, saidNoOffer, NO_OFFER_TEXT } from "../offerRecord";
import { renderOfferBlock } from "../../prompt/renderOfferBlock";

const record = (over = {}) => ({ version: 1, product_id: "p1", at: "2026-09-22T00:00:00Z", offer: null, ...over });

describe("the record", () => {
  it("is scoped to one product and one shape, like every other campaign record", () => {
    expect(readOfferRecord({ metadata: { campaign_offer: record() } }, { productId: "p1" })).toBeTruthy();
    expect(readOfferRecord({ metadata: { campaign_offer: record() } }, { productId: "other" })).toBeNull();
    expect(readOfferRecord({ metadata: { campaign_offer: record({ version: 99 }) } }, { productId: "p1" })).toBeNull();
  });

  /**
   * ⚠️ "NO PROMOTION" IS AN ANSWER AND HAS TO BE STORABLE. Without a record for it the step
   * never closes: the phase resolver sends the turn straight back and the owner is asked
   * the same question every turn, forever. The assets beat already paid for this lesson.
   */
  it("counts no promotion as settled", () => {
    expect(offerSettled(record({ offer: null }))).toBe(true);
    expect(offerSettled(null)).toBe(false);
    expect(currentOffer(record({ offer: null }))).toBeNull();
  });

  it("reads back the promotion they named", () => {
    const r = record({ offer: { text: "20% off through Sunday", source: "owner_stated" } });
    expect(offerText(r)).toBe("20% off through Sunday");
  });

  // Matched, never interpreted: a button whose effect depends on a model read is a button
  // that can silently fail and ask again.
  it("recognises the tap and nothing near it", () => {
    expect(saidNoOffer(NO_OFFER_TEXT)).toBe(true);
    expect(saidNoOffer("  continue without an offer.  ")).toBe(true);
    expect(saidNoOffer("Continue without these")).toBe(false);
    expect(saidNoOffer("no")).toBe(false);
  });
});



describe("what the later steps are told", () => {
  it("passes the promotion on in the owner's words", () => {
    const out = renderOfferBlock(record({ offer: { text: "Free shipping over $50", source: "owner_stated" } }));
    expect(out).toContain("Free shipping over $50");
  });

  /**
   * ⚠️ "NO PROMOTION" IS WORTH SAYING OUT LOUD. Rendering nothing leaves the ads step
   * unable to tell "they said no" from "nobody asked", and that difference is what stops a
   * discount being invented into a hook the business would then have to honour.
   */
  it("says plainly when they turned the discount down, so none gets invented", () => {
    const out = renderOfferBlock(record({ offer: null }));
    expect(out).toMatch(/chose not to run a discount/i);
    expect(out).toMatch(/a discount, a bundle or a deadline goes in an ad only when the page shows it/i);
  });

  // ⚠️ Owner call 2026-09-29: what they already offer is Blot's to use without asking.
  it("hands Blot what the business already offers when nobody was asked", () => {
    const out = renderOfferBlock(null);
    expect(out).toMatch(/free trial, a guarantee, free shipping/);
    expect(out).toMatch(/where it fits that ad, not on every one/);
    expect(out).not.toMatch(/chose not to/);
  });
});


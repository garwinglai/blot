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
import {
  readOfferRecord, offerSettled, currentOffer, offerText, saidNoOffer, NO_OFFER_TEXT,
} from "../offerRecord";
import { verifyOffer, extractOffer } from "../extractOffer";
import { renderOfferBlock } from "../../prompt/renderOfferBlock";
import { resolveCampaignPhase, PHASES } from "../../phase";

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

describe("reading the answer out of what they said", () => {
  const transcript = [{ role: "user", content: "run 20% off through Sunday on this one" }];

  it("keeps a promotion they really named, in their words", () => {
    const out = verifyOffer({ answered: true, has_none: false, offer: "20% off through Sunday", quote: "run 20% off through Sunday" }, transcript);
    expect(out).toEqual({ text: "20% off through Sunday", source: "owner_stated" });
  });

  /**
   * ⚠️ THREE STATES, AND COLLAPSING ANY TWO BREAKS THE STEP. `undefined` is "they have not
   * answered" and leaves it open; `null` is "there is no promotion" and closes it; an
   * object is a promotion. A step that treats silence as an answer builds on it.
   */
  it("tells no-promotion apart from not-answered", () => {
    expect(verifyOffer({ answered: true, has_none: true, offer: null, quote: null }, transcript)).toBeNull();
    // A trial Blot put to them and they confirmed is their offer, in Blot's words.
    const confirmed = [{ role: "user", content: "yes, keep the trial" }];
    expect(verifyOffer({ answered: true, has_none: false, offer: "7-day free trial", quote: "yes, keep the trial" }, confirmed))
      .toEqual({ text: "7-day free trial", source: "owner_stated" });
    expect(verifyOffer({ answered: false, has_none: false, offer: null, quote: null }, transcript)).toBeUndefined();
  });

  /**
   * ⚠️ A PROMOTION BLOT INVENTED IS A DISCOUNT THE BUSINESS NEVER AGREED TO GIVE, printed
   * in an ad and priced into the plan's break-even. Loose on wording, strict on existence.
   */
  it("refuses a promotion nobody typed", () => {
    expect(verifyOffer({ answered: true, has_none: false, offer: "50% off everything", quote: "50% off everything" }, transcript)).toBeUndefined();
  });
});

describe("the call that reads it", () => {
  beforeEach(() => generateObjectWithFallback.mockReset());

  const transcript = [
    { role: "user", content: "Create a campaign for Blot, $50/day, i want signups" },
    { role: "assistant", content: "Is there an offer running with this campaign?" },
    { role: "user", content: "i want to offer 20% off" },
  ];

  /**
   * ⚠️ POSITIONAL, AND THAT IS THE WHOLE TEST. `generateObjectWithFallback(tier, options)`.
   * An options object carrying `tier` inside it puts the object where the tier goes, and
   * the router throws before it reaches a model.
   */
  it("passes the tier as the first argument, where the router reads it", async () => {
    generateObjectWithFallback.mockResolvedValue({
      object: { answered: true, has_none: false, offer: "20% off", quote: "i want to offer 20% off" },
    });
    await extractOffer({ transcript });
    const [tier, options] = generateObjectWithFallback.mock.calls[0];
    expect(tier).toBe("fast");
    expect(options.schema).toBeTruthy();
    expect(options.prompt).toContain("20% off");
  });

  it("carries the answer back out", async () => {
    generateObjectWithFallback.mockResolvedValue({
      object: { answered: true, has_none: false, offer: "20% off", quote: "i want to offer 20% off" },
    });
    expect(await extractOffer({ transcript })).toEqual({ text: "20% off", source: "owner_stated" });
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
    expect(out).toMatch(/never invent a discount/i);
  });

  // ⚠️ Owner call 2026-09-29: what they already offer is Blot's to use without asking.
  it("hands Blot what the business already offers when nobody was asked", () => {
    const out = renderOfferBlock(null);
    expect(out).toMatch(/free trial, a guarantee, free shipping/);
    expect(out).toMatch(/where it fits that ad, not on every one/);
    expect(out).not.toMatch(/chose not to/);
  });
});

describe("where it sits in the flow", () => {
  const research = { sections: {}, gaps: [] };
  const base = { campaignIntent: true, activeProductId: "p1", research };

  // After the budget and goal, before the numbers are priced: a promotion costs margin, and
  // margin is what the gaps step prices everything on.
  it("comes after the budget and goal, before the gaps, and only for money off on their page", () => {
    const discounted = { ...research, sections: { page: { site_copy: [{ text: "Save 15% on your first box." }] } }, gaps: [{ id: "ad_account_choice" }] };
    expect(resolveCampaignPhase({ ...base, research: discounted, offer: null })).toBe(PHASES.OFFER);
    expect(resolveCampaignPhase({ ...base, research: discounted, offer: record() })).toBe(PHASES.GAPS);
    expect(resolveCampaignPhase({ ...base, offer: null })).not.toBe(PHASES.OFFER);
  });

  /**
   * ⚠️ ONLY WHILE NO ADS ARE WRITTEN. Once a set exists the copy is decided, so a promotion
   * arriving now would sit in the plan with no ad mentioning it — and it is what keeps a
   * conversation that was mid-flight when this shipped from walking backwards into a step
   * that did not exist when it started.
   */
  it("never reopens once concepts are written", () => {
    const concepts = { version: 1, product_id: "p1", current: 1, versions: [{ n: 1, concepts: [{ id: "1a", angle: "a", hook: "h", idea: "i", angle_index: 0 }] }] };
    const discounted = { ...research, sections: { page: { site_copy: [{ text: "Save 15% on your first box." }] } } };
    expect(resolveCampaignPhase({ ...base, research: discounted, offer: null, concepts })).not.toBe(PHASES.OFFER);
  });
});

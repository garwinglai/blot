import { describe, it, expect } from "vitest";
import { readMeasurement, readSiteFunnel } from "../measurement";
import { NOT_A_CONVERSION } from "@/lib/ads/pixel/pixelEventMap";

const PIXEL = "1111146234549821";

/**
 * The live dogfood pixel on 2026-08-20, keyed the way getPixelEventBreakdown
 * returns it (alnum-uppercase). Every custom event is a BUTTON CLICK, and the
 * campaign was bidding for LEAD — which is why Meta reported leads while the
 * database held none. This fixture IS the bug.
 */
const CLICKS_ONLY = { PAGEVIEW: 5680, LEADTRYFREE: 30, LEADFREEANALAYSIS: 12, VIEWMORECHALLENGE: 3 };
const ALL_CLICKS = {
  pixel_id: PIXEL,
  entries: { "Lead | Try Free": NOT_A_CONVERSION, "Lead | Free Analaysis": NOT_A_CONVERSION, "View More Challenge": NOT_A_CONVERSION },
};

const read = (over = {}) =>
  readMeasurement({ pixelId: PIXEL, eventCode: "LEAD", volumes: CLICKS_ONLY, storedMap: ALL_CLICKS, reportedResults: 14, ...over });

describe("the campaign that reported leads it never got", () => {
  it("calls the event out as never firing", () => {
    const m = read();
    expect(m.state).toBe("event_never_fires");
    expect(m.trust).toBe("unreliable");
    expect(m.fires_28d).toBe(0);
    expect(m.pixel_records_no_conversion).toBe(true);
  });

  /** The receipt. A vague "may be misconfigured" is what people scroll past. */
  it("puts Meta's count and the pixel's count in one sentence", () => {
    expect(read().contradiction).toBe(
      "Meta reports 14 Lead results for this campaign, and this pixel has fired Lead 0 times in the last 28 days. Both cannot be true.",
    );
  });

  it("says nothing about a contradiction when Meta reported nothing either", () => {
    expect(read({ reportedResults: 0 }).contradiction).toBe(null);
  });
});

describe("confidence before severity", () => {
  /**
   * ⚠️ THE HONEST ANSWER OUTRANKS THE SCARIER ONE. With events still unidentified,
   * one of them may BE the campaign's conversion — claiming "never fires" would be
   * a guess dressed as a finding.
   */
  it("reports unmapped, not never-fires, while events are unanswered", () => {
    const m = read({ storedMap: null });
    expect(m.state).toBe("unmapped");
    expect(m.trust).toBe("partial");
    expect(m.unmapped_events).toContain("LEADTRYFREE");
  });

  it("clears once the owner's answer supplies the event", () => {
    const m = read({ storedMap: { pixel_id: PIXEL, entries: { "Lead | Try Free": "LEAD" } } });
    expect(m.state).toBe("ok");
    expect(m.trust).toBe("reliable");
    expect(m.fires_28d).toBe(30);
  });

  it("counts a standard-named event toward itself with no mapping at all", () => {
    const m = read({ eventCode: "PURCHASE", volumes: { PURCHASE: 9, PAGEVIEW: 400 }, storedMap: null });
    expect(m.state).toBe("ok");
    expect(m.fires_28d).toBe(9);
  });
});

describe("states that are not a broken pixel", () => {
  /** ⚠️ A FAILED READ MUST NEVER BECOME AN ACCUSATION. */
  it("stays silent when the pixel could not be read", () => {
    const m = read({ volumes: null });
    expect(m.state).toBe("unverified");
    expect(m.trust).toBe("unknown");
    expect(m.contradiction).toBe(null);
  });

  it("separates a silent pixel from a wrong event", () => {
    const m = read({ volumes: {} });
    expect(m.state).toBe("pixel_silent");
    expect(m.total_events_28d).toBe(0);
  });

  it("names a missing pixel as its own problem", () => {
    const m = read({ pixelId: null });
    expect(m.state).toBe("no_pixel");
    expect(m.trust).toBe("unreliable");
  });
});

/**
 * ⚠️ META SPELLS IT INITIATED_CHECKOUT ON THE AD SET AND InitiateCheckout ON THE
 * PIXEL. Without the alias a healthy checkout campaign gets accused of bidding
 * for an event that never fires.
 */
describe("Meta's own spelling", () => {
  it("matches INITIATED_CHECKOUT to the pixel's InitiateCheckout", () => {
    const m = read({ eventCode: "INITIATED_CHECKOUT", volumes: { INITIATECHECKOUT: 22 }, storedMap: null });
    expect(m.state).toBe("ok");
    expect(m.fires_28d).toBe(22);
  });
});

describe("a custom event chosen as the target", () => {
  it("is matched by name on the pixel, not through the mapping", () => {
    const m = read({ eventCode: "OTHER", customEventStr: "Lead | Try Free" });
    expect(m.state).toBe("ok");
    expect(m.fires_28d).toBe(30);
    expect(m.event_label).toBe("Lead | Try Free");
  });

  it("is never-fires when the named event is not on the pixel", () => {
    const m = read({ eventCode: "OTHER", customEventStr: "Signup Complete" });
    expect(m.state).toBe("event_never_fires");
    expect(m.event_label).toBe("Signup Complete");
  });
});

/**
 * ⚠️ THE ONLY FIELD THAT SEPARATES "THE ADS ARE BAD" FROM "THE SITE IS BAD".
 * Every other number on the fact sheet is ad-attributed, so both cases read the
 * same while the fix is opposite.
 */
describe("the site's own funnel", () => {
  const site = (over = {}) =>
    readSiteFunnel({ pixelId: PIXEL, volumes: CLICKS_ONLY, storedMap: ALL_CLICKS, event: "LEAD", ...over });

  it("rates every completed conversion against all site visitors", () => {
    const s = site({ volumes: { PAGEVIEW: 4000, PURCHASE: 80 }, storedMap: null, event: "PURCHASE" });
    expect(s.visitors_28d).toBe(4000);
    expect(s.conversions_28d).toEqual({ PURCHASE: { count: 80, per_100_visitors: 2 } });
    expect(s.campaign_event_per_100_visitors).toBe(2);
  });

  /** The site converts nobody from ANY source — no creative change fixes that. */
  it("reports an empty conversion set when every event is a click", () => {
    const s = site();
    expect(s.visitors_28d).toBe(5680);
    expect(s.conversions_28d).toEqual({});
    expect(s.campaign_event_per_100_visitors).toBe(null);
  });

  it("says nothing when the pixel could not be read or has no page views", () => {
    expect(site({ volumes: null })).toBe(null);
    expect(site({ volumes: { LEADTRYFREE: 30 } })).toBe(null);
  });

  /** ⚠️ Never presentable as this campaign's traffic. The caveat travels with it. */
  it("carries its own not-attributed warning", () => {
    expect(site().caveat).toMatch(/not attributed/i);
  });
});

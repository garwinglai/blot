import { describe, it, expect } from "vitest";
import {
  runLength,
  durabilityFacts,
  BUILDING_DAYS, PROVEN_DAYS, adStats, dominant, durabilityOf, formatHeadline, marketStats,
} from "../competitorStats";

const NOW = Date.parse("2026-09-01T00:00:00.000Z");
const daysAgo = (n) => new Date(NOW - n * 86400000).toISOString();

const ad = (days, extra = {}) => ({
  ad_delivery_start_time: days == null ? null : daysAgo(days),
  ad_creative_bodies: ["copy"],
  ...extra,
});

describe("durabilityOf", () => {
  it("calls an ad past 90 days proven", () => {
    expect(durabilityOf(ad(PROVEN_DAYS), NOW)).toBe("proven");
    expect(durabilityOf(ad(485), NOW)).toBe("proven");
  });

  it("calls 30 to 89 days building", () => {
    expect(durabilityOf(ad(BUILDING_DAYS), NOW)).toBe("building");
    expect(durabilityOf(ad(PROVEN_DAYS - 1), NOW)).toBe("building");
  });

  it("calls anything newer testing", () => {
    expect(durabilityOf(ad(1), NOW)).toBe("testing");
    expect(durabilityOf(ad(BUILDING_DAYS - 1), NOW)).toBe("testing");
  });

  /**
   * An ad with no start date is an ad we cannot date, and treating it as proven
   * would put an unknown in the one bucket the page presents as evidence.
   */
  it("treats an undated ad as testing rather than proven", () => {
    expect(durabilityOf(ad(null), NOW)).toBe("testing");
    expect(durabilityOf({}, NOW)).toBe("testing");
  });
});

describe("adStats", () => {
  it("counts the whole library, buckets it, and sums variations", () => {
    const st = adStats([
      ad(485, { media_type: "image", variations: 4 }),
      ad(120, { media_type: "image", variations: 2 }),
      ad(60, { media_type: "video" }),
      ad(5, { media_type: "video", variations: 1 }),
      ad(2, { media_type: "carousel" }),
    ], NOW);

    expect(st.live).toBe(5);
    expect(st.durability).toEqual({ proven: 2, building: 1, testing: 2 });
    expect(st.formats).toEqual({ video: 2, image: 2, carousel: 1 });
    expect(st.longest_days).toBe(485);
    expect(st.median_days).toBe(60);
    expect(st.variations).toBe(7);
  });

  it("survives an empty library without inventing a longest runner", () => {
    const st = adStats([], NOW);
    expect(st.live).toBe(0);
    expect(st.longest_days).toBeNull();
    expect(st.median_days).toBeNull();
    expect(st.durability).toEqual({ proven: 0, building: 0, testing: 0 });
  });
});

describe("dominant format", () => {
  it("names a format only when it holds at least half the slate", () => {
    expect(dominant({ video: 6, image: 4, carousel: 0 })).toBe("video");
    expect(dominant({ video: 10, image: 0, carousel: 0 })).toBe("video");
  });

  /**
   * A plurality is not a verdict. Calling a 4/3/3 split "video" would push a
   * reader toward a format their rivals have not committed to.
   */
  it("returns null on a merely-leading format", () => {
    expect(dominant({ video: 4, image: 3, carousel: 3 })).toBeNull();
  });

  it("returns null when nothing is running", () => {
    expect(dominant({ video: 0, image: 0, carousel: 0 })).toBeNull();
    expect(dominant({})).toBeNull();
  });
});

describe("marketStats", () => {
  const brands = [
    { page_name: "Jumptastic", stats: adStats([ad(485, { media_type: "image" }), ad(10, { media_type: "image" })], NOW) },
    { page_name: "Bounce House Atlanta", stats: adStats([ad(200, { media_type: "image" }), ad(120, { media_type: "video" }), ad(3, { media_type: "video" })], NOW) },
  ];

  it("sums the set and keeps the longest runner across it", () => {
    const m = marketStats(brands);
    expect(m.brands).toBe(2);
    expect(m.live).toBe(5);
    expect(m.durability).toEqual({ proven: 3, building: 0, testing: 2 });
    expect(m.formats).toEqual({ video: 2, image: 3, carousel: 0 });
    expect(m.longest_days).toBe(485);
    expect(m.median_live).toBe(3);
  });

  /**
   * The charts are drawn from stats computed over each brand's FULL library. A
   * brand carrying no stats is a row written before this shipped, and counting
   * its display ads instead would silently halve the totals.
   */
  it("ignores brands with no stats rather than guessing from their ads", () => {
    expect(marketStats([{ page_name: "Old row", ads: [ad(5), ad(6)] }])).toBeNull();
    expect(marketStats([...brands, { page_name: "Old row", ads: [ad(5)] }]).live).toBe(5);
  });

  it("returns null for an empty set", () => {
    expect(marketStats([])).toBeNull();
    expect(marketStats()).toBeNull();
  });
});

describe("formatHeadline", () => {
  /**
   * The case that killed the format chart: a real category running nothing but
   * statics drew one segment at 100%, which is a stat wearing a chart's chrome.
   */
  it("names what an all-one-format category is NOT running", () => {
    expect(formatHeadline({ formats: { video: 0, image: 21, carousel: 0 } }))
      .toEqual({ value: "All static images", detail: "no video at all" });
    expect(formatHeadline({ formats: { video: 12, image: 0, carousel: 0 } }))
      .toEqual({ value: "All video", detail: "no statics at all" });
  });

  it("gives the share when one format leads but does not own the slate", () => {
    expect(formatHeadline({ formats: { video: 19, image: 7, carousel: 1 } }))
      .toEqual({ value: "Mostly video", detail: "70% of the slate" });
  });

  it("refuses to call a plurality a default", () => {
    expect(formatHeadline({ formats: { video: 4, image: 3, carousel: 3 } }))
      .toEqual({ value: "Mixed formats", detail: "no clear default" });
  });

  it("returns null when there is nothing to describe", () => {
    expect(formatHeadline(null)).toBeNull();
    expect(formatHeadline({ formats: { video: 0, image: 0, carousel: 0 } })).toBeNull();
  });
});

describe("runLength", () => {
  it("rounds down to the unit the evidence supports", () => {
    expect(runLength(12)).toBe("12d");
    expect(runLength(44)).toBe("44d");
    expect(runLength(45)).toBe("1mo");
    expect(runLength(200)).toBe("6mo");
    expect(runLength(364)).toBe("12mo");
    // ⚠️ "14 months" from a start date is false precision on a number Meta only
    // reports as a start.
    expect(runLength(500)).toBe("over a year");
  });

  it("says nothing when there is no date to reason from", () => {
    expect(runLength(null)).toBeNull();
    expect(runLength(undefined)).toBeNull();
    expect(runLength(NaN)).toBeNull();
  });
});

describe("durabilityFacts", () => {
  it("leads with the longest runner and follows with the churn rate", () => {
    expect(durabilityFacts({ longest_days: 240, median_days: 11, variations: 34 }))
      .toEqual(["longest 8mo", "half under 11d", "34 variations"]);
  });

  /**
   * ⚠️ ONE NUMBER SHOWN TWICE READS AS TWO FINDINGS. A brand running a single ad
   * has an identical longest and median, and "longest 90d · half under 90d" says
   * nothing the first phrase did not.
   */
  it("drops the median when it is the same number as the longest", () => {
    expect(durabilityFacts({ longest_days: 90, median_days: 90, variations: 0 }))
      .toEqual(["longest 3mo"]);
  });

  it("says variation, singular, when there is one", () => {
    expect(durabilityFacts({ longest_days: 10, median_days: 10, variations: 1 }))
      .toEqual(["longest 10d", "1 variation"]);
  });

  it("returns nothing rather than empty phrases for a brand with no stats", () => {
    expect(durabilityFacts(null)).toEqual([]);
    expect(durabilityFacts({})).toEqual([]);
  });
});

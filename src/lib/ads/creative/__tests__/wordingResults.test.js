import { describe, it, expect } from "vitest";
import { readWordingResults, formatWordingResults, MIN_IMPRESSIONS_TO_READ } from "../wordingResults";

const row = (over = {}) => ({
  adId: "ad_1", adName: "Automation", field: "headline",
  text: "Ads on autopilot", impressions: 5000, clicks: 60, spendCents: 4000, conversions: 2,
  ...over,
});

describe("readWordingResults", () => {
  it("reports each wording of an ad separately", () => {
    const [g] = readWordingResults([
      row({ text: "Ads on autopilot", impressions: 5000, clicks: 60 }),
      row({ text: "Your AI media buyer", impressions: 4000, clicks: 20 }),
    ]);
    expect(g.adId).toBe("ad_1");
    expect(g.wordings.map((w) => w.text)).toEqual(["Ads on autopilot", "Your AI media buyer"]);
    expect(g.wordings[0].ctr).toBeCloseTo(1.2);
    expect(g.wordings[1].ctr).toBeCloseTo(0.5);
  });

  /**
   * ⚠️ Meta returns one row per wording per day. Overwriting instead of summing
   * would report a long-running ad's last day as its whole life.
   */
  it("sums the days a wording ran rather than keeping the last one", () => {
    const [g] = readWordingResults([
      row({ impressions: 3000, clicks: 30, spendCents: 2000, conversions: 1 }),
      row({ impressions: 2000, clicks: 20, spendCents: 1500, conversions: 2 }),
    ]);
    expect(g.wordings[0]).toMatchObject({
      impressions: 5000, clicks: 50, spendCents: 3500, conversions: 3,
    });
  });

  it("keeps the bodies and the headlines apart", () => {
    const out = readWordingResults([
      row({ field: "headline", text: "Ads on autopilot" }),
      row({ field: "primary_text", text: "A whole body of copy" }),
    ]);
    expect(out.map((g) => g.field).sort()).toEqual(["headline", "primary_text"]);
  });

  it("keeps two ads apart even when they share a line", () => {
    const out = readWordingResults([
      row({ adId: "ad_1" }),
      row({ adId: "ad_2", adName: "Refund" }),
    ]);
    expect(out).toHaveLength(2);
  });

  it("costs each conversion at that wording's own spend", () => {
    const [g] = readWordingResults([row({ spendCents: 6000, conversions: 3 })]);
    expect(g.wordings[0].costPerConversionCents).toBe(2000);
  });

  it("leaves cost per conversion unset rather than dividing by zero", () => {
    const [g] = readWordingResults([row({ conversions: 0 })]);
    expect(g.wordings[0].costPerConversionCents).toBeNull();
  });

  it("ignores rows with no ad, no field or no text", () => {
    expect(readWordingResults([
      row({ adId: null }), row({ field: null }), row({ text: "   " }),
    ])).toEqual([]);
    expect(readWordingResults(null)).toEqual([]);
  });

  it("puts the most-served wording first, since that is Meta's own verdict", () => {
    const [g] = readWordingResults([
      row({ text: "Rarely served", impressions: 100 }),
      row({ text: "Mostly served", impressions: 9000 }),
    ]);
    expect(g.wordings[0].text).toBe("Mostly served");
  });
});

/**
 * ⚠️ A wording with 200 impressions and one click has a 0.5% CTR that means
 * nothing, and a model shown that number without the caveat will explain it
 * confidently. The floor is the honest part of the calculation.
 */
describe("whether a comparison can be read at all", () => {
  const under = Math.floor(MIN_IMPRESSIONS_TO_READ / 2);

  it("will not read a wording that has barely been served", () => {
    const [g] = readWordingResults([
      row({ text: "Served plenty", impressions: 9000 }),
      row({ text: "Barely served", impressions: under }),
    ]);
    expect(g.wordings.find((w) => w.text === "Barely served").readable).toBe(false);
    expect(g.readable).toBe(false);
  });

  /**
   * ⚠️ Every wording clears the floor, not the leader alone. 40,000 against 80
   * is not a comparison — it is Meta saying it stopped serving the second one.
   */
  it("holds every wording to the floor, not just the leader", () => {
    const [g] = readWordingResults([
      row({ text: "Huge", impressions: 40000, clicks: 800 }),
      row({ text: "Tiny", impressions: 80, clicks: 1 }),
    ]);
    expect(g.wordings[0].readable).toBe(true);
    expect(g.readable).toBe(false);
  });

  it("reads a comparison once both lines have had a real run", () => {
    const [g] = readWordingResults([
      row({ text: "One", impressions: MIN_IMPRESSIONS_TO_READ }),
      row({ text: "Two", impressions: MIN_IMPRESSIONS_TO_READ }),
    ]);
    expect(g.readable).toBe(true);
  });

  it("never calls a single wording a comparison", () => {
    const [g] = readWordingResults([row({ impressions: 100000 })]);
    expect(g.readable).toBe(false);
  });
});

describe("formatWordingResults", () => {
  const results = readWordingResults([
    row({ text: "Ads on autopilot", impressions: 5000, clicks: 60, spendCents: 4000, conversions: 2 }),
    row({ text: "Your AI media buyer", impressions: 4000, clicks: 20, spendCents: 3000, conversions: 0 }),
  ]);

  it("says nothing at all when no ad rotated its copy", () => {
    expect(formatWordingResults([])).toBe("");
    expect(formatWordingResults(readWordingResults([row()]))).toBe("");
  });

  it("gives the analyst every line with its own numbers", () => {
    const out = formatWordingResults(results);
    expect(out).toContain('"Ads on autopilot"');
    expect(out).toContain("1.20% CTR");
    expect(out).toContain('"Your AI media buyer"');
    expect(out).toContain("0.50% CTR");
    expect(out).toContain("$40.00");
  });

  it("prices the conversions a wording actually produced", () => {
    expect(formatWordingResults(results)).toContain("$20.00 per conv");
  });

  /**
   * ⚠️ Silence reads as "no difference". A thin comparison has to say it is thin,
   * out loud, or the analyst fills the gap with a confident sentence.
   */
  it("says outright when there is not enough delivery to call it", () => {
    const thin = readWordingResults([
      row({ text: "One", impressions: 9000 }),
      row({ text: "Two", impressions: 50 }),
    ]);
    const out = formatWordingResults(thin);
    expect(out).toMatch(/too few impressions to read/);
    expect(out).toMatch(/Do not call one a winner/);
  });
});

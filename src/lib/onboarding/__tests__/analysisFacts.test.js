import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { progressFromLead, pageStep } from "../progressFromLead";
import { SPEED_ONLY } from "../leadAuditShape";

/**
 * The sub-lists under each checklist row.
 *
 * ⚠️ THEY EXIST BECAUSE THE CRAWL IS 30 TO 45 SECONDS OF SILENCE. One spinning
 * row for that long is indistinguishable from a hang, and the cure is telling
 * the visitor what is being learned about their own site while it is learned.
 * Which means a fact that is not real defeats the point entirely: this reader
 * checks the numbers against their own website.
 */
const lead = (over = {}) => ({
  stage: "done",
  brand: {
    pages_read: 4,
    analysis: {
      business_name: "Alo Yoga",
      industry: "Fashion & Apparel",
      colors: ["#111111", "#eeeeee"],
      detected_fonts: ["Inter"],
      value_props: ["a", "b", "c"],
      target_audience: "women who train",
    },
    feedstock: { brand_voice_examples: ["Move with intention.", "Studio to street."] },
  },
  audit: { status: SPEED_ONLY, speed: {} },
  ...over,
});

const stepFor = (row, step) => row.find((r) => r.step === step);

describe("progressFromLead rebuilds the sub-lists", () => {
  it("reports what was found, not what was done", () => {
    const crawl = stepFor(progressFromLead(lead()), "crawl");
    expect(crawl.facts).toEqual([
      { key: "more", count: 4, text: "pages read" },
      { key: "colors", text: "Brand colours picked up" },
      { key: "fonts", count: 1, text: "font" },
    ]);
  });

  /**
   * ⚠️ THE KEYS ARE WHAT LET A COUNT UPDATE IN PLACE. The analyze route upserts
   * facts by key so "1 of 3 read" becomes "2 of 3 read" on the same line instead
   * of stacking three lines, and the checklist matches them against the
   * placeholder rows it drew before any value existed. A fact without a key is
   * dropped by both.
   */
  it("gives every fact a key", () => {
    const rows = progressFromLead(lead());
    const all = rows.flatMap((r) => r.facts || []);
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((f) => typeof f.key === "string" && f.key)).toBe(true);
  });

  it("leads the analysis row with their own business name", () => {
    // The cheapest proof available that the crawl landed on the right site.
    const analysis = stepFor(progressFromLead(lead()), "analysis");
    expect(analysis.facts[0]).toEqual({ key: "name", text: "Alo Yoga" });
    expect(analysis.facts).toContainEqual({ key: "props", count: 3, text: "value props" });
    expect(analysis.facts).toContainEqual({ key: "voice", count: 2, text: "voice examples" });
  });

  it("omits a fact rather than reporting a zero", () => {
    // "0 value props" is worse than no row: it reads as a failure where the
    // truth is that the page did not say.
    const bare = lead({ brand: { pages_read: 1, analysis: { business_name: "Acme" } } });
    const analysis = stepFor(progressFromLead(bare), "analysis");
    expect(analysis.facts).toEqual([{ key: "name", text: "Acme" }]);
    expect(stepFor(progressFromLead(bare), "crawl").facts)
      .toEqual([{ key: "more", count: 1, text: "page read" }]);
  });

  it("survives a lead whose brand read failed", () => {
    const broken = lead({ brand: null });
    expect(() => progressFromLead(broken)).not.toThrow();
    expect(stepFor(progressFromLead(broken), "crawl").facts).toEqual([]);
  });

  it("singularises on one of a thing", () => {
    const one = lead({ brand: { pages_read: 1, analysis: { colors: ["#000"], value_props: ["a"] } } });
    expect(stepFor(progressFromLead(one), "crawl").facts).toEqual([
      { key: "more", count: 1, text: "page read" },
      { key: "colors", text: "Brand colours picked up" },
    ]);
    expect(stepFor(progressFromLead(one), "analysis").facts)
      .toEqual([{ key: "props", count: 1, text: "value prop" }]);
  });
});

describe("pageStep tells a missing number from a failed step", () => {
  it("does not mark a measured page as failed", () => {
    const step = pageStep({ status: SPEED_ONLY, speed: {} });
    expect(step.done).toBe(true);
    expect(step.failed).toBeFalsy();
  });

  it("does not mark an unmeasurable page as failed either", () => {
    // Google declining to measure is not the step breaking, and a red triangle
    // would say it was.
    const step = pageStep({ status: SPEED_ONLY, speed: null });
    expect(step.failed).toBeUndefined();
    expect(step.done).toBe(true);
  });

  it("marks a page that could not be opened at all as failed", () => {
    expect(pageStep(null)).toMatchObject({ done: true, failed: true });
  });
});

/**
 * ⚠️ THIS IS A REGRESSION TEST FOR A CHANGE THAT SILENTLY DID NOTHING. The
 * pre-signup brand read passes `maxProductPages: 0` to skip a whole round trip,
 * and smartCrawl read it as `options.maxProductPages || 3` — so zero became
 * three and the caller went on paying for the fetch it had opted out of. It
 * shipped, and the only evidence was one line in a production log reading
 * "Crawled 3 product pages for prices" on a run that had asked for none.
 */
describe("smartCrawl treats zero as an answer", () => {
  const source = readFileSync(
    resolve(__dirname, "../../../services/scraping/smartCrawl.js"),
    "utf8",
  );

  it("defaults its page limits with ?? rather than ||", () => {
    expect(source).toContain("options.maxProductPages ?? 3");
    expect(source).toContain("options.maxAdditionalPages ?? 3");
    expect(source).not.toMatch(/options\.max\w+Pages\s*\|\|/);
  });

  it("still has the pre-signup caller opting out", () => {
    const brand = readFileSync(
      resolve(__dirname, "../../../services/brand/analyzeBrandFromUrl.js"),
      "utf8",
    );
    expect(brand).toContain("maxProductPages: 0");
  });
});

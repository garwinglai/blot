import { describe, it, expect } from "vitest";
import { stripOdometerRuns, normalizeScrapedMarkdown } from "../normalizeScrapedMarkdown";

// The exact strings recovered from branding.scraped_pages for blot.dev
// (business bcd41b11, fetched 2026-08-10). Kept verbatim so this test fails if
// the shape RollingNumber emits ever changes.
const LIGHT_PLAN = "$0012345678900123456789/month";
const PRO_PLAN = "$001234567890012345678900123456789/month";

describe("stripOdometerRuns", () => {
  it("removes the two-digit price odometer that shipped on blot.dev", () => {
    expect(stripOdometerRuns(LIGHT_PLAN)).toBe("/month");
  });

  it("removes the three-digit variant", () => {
    expect(stripOdometerRuns(PRO_PLAN)).toBe("/month");
  });

  it("takes the currency symbol with it, leaving no stranded $", () => {
    expect(stripOdometerRuns(`Light\n\n${LIGHT_PLAN}\n\nBilled every 6 months`))
      .toBe("Light\n\n/month\n\nBilled every 6 months");
  });

  it("handles a separator inside the run, as a formatted number keeps one", () => {
    // 1,000 → column, comma, three columns
    const commad = "$00123456789,001234567890012345678900123456789";
    expect(stripOdometerRuns(commad)).toBe("");
  });

  it("clears every occurrence on the page, not just the first", () => {
    const page = `Light\n${LIGHT_PLAN}\nPro\n${PRO_PLAN}\n`;
    expect(stripOdometerRuns(page)).toBe("Light\n/month\nPro\n/month\n");
  });

  // ── What it must NOT eat ──────────────────────────────────────────────

  it("leaves a bare 0-9 specimen alone — that is real page content", () => {
    // Font specimens and keypad graphics genuinely print this. The doubled
    // leading zero is the only thing separating them from an odometer.
    const specimen = "Numerals: 0123456789";
    expect(stripOdometerRuns(specimen)).toBe(specimen);
  });

  it("leaves real prices alone", () => {
    const real = "Just $59/month, or $119 for the Pro plan.";
    expect(stripOdometerRuns(real)).toBe(real);
  });

  it("leaves real credit counts alone", () => {
    // These are plain text on the page, not odometers — and they are exactly
    // the copy the ad writer is supposed to be grounded in.
    const credits = "- 3,000 free credits\n- No credit card trial";
    expect(stripOdometerRuns(credits)).toBe(credits);
  });

  it("leaves long ordinary digit runs alone", () => {
    const order = "Order #10023456789 shipped";
    expect(stripOdometerRuns(order)).toBe(order);
  });

  // ── Degenerate input ──────────────────────────────────────────────────

  it("passes through empty, null and non-string input untouched", () => {
    expect(stripOdometerRuns("")).toBe("");
    expect(stripOdometerRuns(null)).toBe(null);
    expect(stripOdometerRuns(undefined)).toBe(undefined);
  });
});

describe("normalizeScrapedMarkdown", () => {
  it("applies the odometer strip", () => {
    expect(normalizeScrapedMarkdown(LIGHT_PLAN)).toBe("/month");
  });

  it("is idempotent — running it twice changes nothing further", () => {
    const once = normalizeScrapedMarkdown(`Pricing\n${LIGHT_PLAN}\n${PRO_PLAN}`);
    expect(normalizeScrapedMarkdown(once)).toBe(once);
  });
});

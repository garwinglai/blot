import { describe, it, expect } from "vitest";
import { readPageSpeed } from "../pageSpeed";

const URL = "https://shop.com/serum";

/** PSI's real shape: field percentiles are integers, CLS rides ×100 to stay one. */
const payload = (over = {}) => ({
  loadingExperience: {
    overall_category: "AVERAGE",
    metrics: {
      LARGEST_CONTENTFUL_PAINT_MS: { percentile: 4200, category: "SLOW" },
      INTERACTION_TO_NEXT_PAINT: { percentile: 180, category: "FAST" },
      CUMULATIVE_LAYOUT_SHIFT_SCORE: { percentile: 12, category: "AVERAGE" },
    },
  },
  lighthouseResult: {
    categories: { performance: { score: 0.42 } },
    audits: {
      "largest-contentful-paint": { numericValue: 5120.4 },
      "first-contentful-paint": { numericValue: 1800 },
      "total-blocking-time": { numericValue: 640 },
      "speed-index": { numericValue: 4400 },
      "cumulative-layout-shift": { numericValue: 0.1234 },
    },
  },
  ...over,
});

describe("what real visitors experienced", () => {
  it("grades each vital against Chrome's own thresholds", () => {
    const f = readPageSpeed(URL, payload()).field;
    expect(f.largest_contentful_paint_ms).toBe(4200);
    expect(f.largest_contentful_paint_ms_verdict).toBe("poor");
    expect(f.interaction_to_next_paint_ms_verdict).toBe("good");
    expect(f.cumulative_layout_shift).toBe(0.12);
    expect(f.cumulative_layout_shift_verdict).toBe("needs work");
    expect(f.overall).toBe("needs work");
  });

  /**
   * ⚠️ A LAB RESULT IS A PREDICTION AND A FIELD RESULT IS A MEASUREMENT. Quoting
   * a simulated run as what visitors experienced is the one way this fact misleads.
   */
  it("says which of the two the verdict rests on", () => {
    expect(readPageSpeed(URL, payload()).source).toMatch(/real visitors/i);
    expect(readPageSpeed(URL, payload({ loadingExperience: null })).source).toMatch(/simulated/i);
  });
});

describe("the simulated run", () => {
  it("reads the lab metrics a low-traffic page still gets", () => {
    const lab = readPageSpeed(URL, payload({ loadingExperience: null })).lab;
    expect(lab).toEqual({
      performance_score: 42,
      largest_contentful_paint_ms: 5120,
      first_contentful_paint_ms: 1800,
      total_blocking_time_ms: 640,
      speed_index_ms: 4400,
      cumulative_layout_shift: 0.123,
    });
  });
});

describe("nothing to say", () => {
  it("returns null rather than an empty shell", () => {
    expect(readPageSpeed(URL, {})).toBe(null);
    expect(readPageSpeed(URL, { loadingExperience: { overall_category: "FAST" } })).toBe(null);
  });
});

/**
 * ⚠️ REAL VISITORS TO THE SITE BEAT A SIMULATION OF THE PAGE. Chrome only reports a
 * URL once it has traffic of its own, so a brand new ad landing page has none while
 * the domain under it often has plenty. Google returns both in one response, so
 * ignoring the origin half threw away real-world data for free.
 */
describe("falling back to the whole site's real visitors", () => {
  const originOnly = {
    originLoadingExperience: {
      overall_category: "SLOW",
      metrics: { LARGEST_CONTENTFUL_PAINT_MS: { percentile: 5200, category: "SLOW" } },
    },
    lighthouseResult: { categories: { performance: { score: 0.5 } }, audits: {} },
  };

  it("uses origin data when the page itself has none", () => {
    const out = readPageSpeed("https://blot.dev/new-lander", originOnly);
    expect(out.field.largest_contentful_paint_ms).toBe(5200);
    expect(out.field.scope).toBe("whole site");
  });

  /** ⚠️ It must never be quoted as this page's own measurement. */
  it("says plainly that it is the site, not the page", () => {
    expect(readPageSpeed("https://blot.dev/new-lander", originOnly).source).toMatch(/not this page specifically/);
  });

  it("prefers the page's own data whenever it exists", () => {
    const both = {
      loadingExperience: { overall_category: "FAST", metrics: { LARGEST_CONTENTFUL_PAINT_MS: { percentile: 1800, category: "FAST" } } },
      ...originOnly,
    };
    const out = readPageSpeed("https://blot.dev", both);
    expect(out.field.largest_contentful_paint_ms).toBe(1800);
    expect(out.field.scope).toBeUndefined();
    expect(out.source).toMatch(/real visitors to this page/);
  });
});

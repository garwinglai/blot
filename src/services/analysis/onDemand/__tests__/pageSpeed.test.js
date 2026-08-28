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
      // Nothing in this fixture's audits is a flagged opportunity, so there is no cause to name.
      opportunities: [],
    });
  });
});

/**
 * ⚠️ THE HALF OF EVERY RESPONSE WE USED TO DISCARD. readLab took six timing numbers out of a
 * Lighthouse report and threw away the audits that name the exact files and the milliseconds each
 * one costs. So the read had "4.4 seconds" and nothing else, and invented "serve the above-fold
 * images as AVIF instead of WebP" while holding a response that named the real files and the real
 * saving. Three developer tickets, all guesses, all avoidable from data already paid for.
 */
describe("what Google measured as the cause", () => {
  const withAudits = (audits) => readPageSpeed(URL, {
    loadingExperience: null,
    lighthouseResult: { categories: { performance: { score: 0.42 } }, audits },
  }).lab.opportunities;

  it("names the files and what fixing them saves", () => {
    const [op] = withAudits({
      "unused-javascript": {
        title: "Reduce unused JavaScript",
        score: 0.3,
        details: { overallSavingsMs: 1200, overallSavingsBytes: 348160, items: [{ url: "https://cdn.x.com/a/main.abc123.js" }] },
      },
    });
    expect(op.savings_ms).toBe(1200);
    expect(op.savings_kb).toBe(340);
    expect(op.files).toEqual(["main.abc123.js"]);
  });

  /** The one line that frames every other: WHAT the visitor is actually waiting for. */
  it("keeps the largest-element audit even though it saves nothing by itself", () => {
    const ops = withAudits({
      "largest-contentful-paint-element": {
        title: "Largest Contentful Paint element",
        score: null,
        details: { items: [{ items: [{ node: { nodeLabel: "Hero image" } }] }] },
      },
    });
    expect(ops[0].element).toBe("Hero image");
  });

  it("puts the largest element first, then whatever saves the most", () => {
    const ops = withAudits({
      "unused-javascript": { title: "JS", score: 0.3, details: { overallSavingsMs: 1200, items: [] } },
      "largest-contentful-paint-element": { title: "LCP element", score: null, details: { items: [{ node: { nodeLabel: "Hero" } }] } },
      "modern-image-formats": { title: "Images", score: 0.4, details: { overallSavingsMs: 600, items: [] } },
    });
    expect(ops.map((o) => o.id)).toEqual(["largest-contentful-paint-element", "unused-javascript", "modern-image-formats"]);
  });

  /** ⚠️ A LIST PADDED WITH SUB-TENTH-OF-A-SECOND ITEMS TEACHES THE OWNER TO SKIM THE REAL ONE. */
  it("drops a saving too small to be worth a sentence", () => {
    expect(withAudits({ "unused-css-rules": { title: "CSS", score: 0.5, details: { overallSavingsMs: 40, items: [] } } })).toEqual([]);
  });

  it("ignores an audit the page already passes", () => {
    expect(withAudits({ "unused-javascript": { title: "JS", score: 1, details: { overallSavingsMs: 900, items: [] } } })).toEqual([]);
  });

  it("says nothing rather than guessing when there are no audits at all", () => {
    expect(withAudits({})).toEqual([]);
  });

  /**
   * ⚠️ THE ONLY OPPORTUNITY MOST OWNERS CAN ACT ON, AND IT WAS COMING BACK EMPTY. Nearly every page
   * we read is on Shopify, Wix or a funnel builder, where the owner cannot edit the theme bundle —
   * so "reduce unused JavaScript" names a file they have no way to touch. What they CAN change is
   * which apps are installed, and this is the audit that names them. It reports per-vendor, so its
   * items carry `entity` and its total sits at `details.summary.wastedMs`; the shape read `url` and
   * `overallSavingsMs`, so it matched neither and produced nothing. The audits an owner is powerless
   * over came through cleanly and the one they own came through not at all.
   */
  it("names the apps someone installed, which is the part an owner controls", () => {
    const [op] = withAudits({
      "third-party-summary": {
        title: "Reduce the impact of third-party code",
        score: 0.2,
        details: {
          summary: { wastedMs: 940 },
          items: [{ entity: "Junip", blockingTime: 610 }, { entity: { text: "Klaviyo" }, blockingTime: 330 }],
        },
      },
    });
    expect(op.savings_ms).toBe(940);
    expect(op.files).toEqual(["Junip", "Klaviyo"]);
  });

  /** A vendor name beats a filename, but only where there is one — everything else is unchanged. */
  it("still falls back to the file when an audit names no vendor", () => {
    const [op] = withAudits({
      "render-blocking-resources": {
        title: "Eliminate render-blocking resources",
        score: 0.3,
        details: { overallSavingsMs: 700, items: [{ url: "https://cdn.x.com/analytics.js" }] },
      },
    });
    expect(op.files).toEqual(["analytics.js"]);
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

/**
 * ⚠️ A BUILD ARTIFACT'S NAME IS NOT A NAME. Bundlers fingerprint their output with a hash of its
 * contents, so `9160-20d9f40764528c46.js` is a different string after every deploy — "trim
 * 9160-20d9f40764528c46.js" points at a file that will not exist tomorrow. Live on blot.dev that
 * was one of the two files Blot named in its top finding.
 */
describe("naming a file the owner can actually find", () => {
  const filesFor = (urls) => readPageSpeed(URL, {
    loadingExperience: null,
    lighthouseResult: {
      categories: { performance: { score: 0.42 } },
      audits: { "unused-javascript": { title: "JS", score: 0.3, details: { overallSavingsMs: 900, items: urls.map((url) => ({ url })) } } },
    },
  }).lab.opportunities[0].files;

  it("keeps a stable name, which is the third-party script someone added on purpose", () => {
    expect(filesFor(["https://connect.facebook.net/en_US/sdk.js"])).toEqual(["sdk.js"]);
  });

  it("describes a fingerprinted bundle instead of naming it", () => {
    expect(filesFor(["https://blot.dev/_next/static/chunks/9160-20d9f40764528c46.js"]))
      .toEqual(["your own app code"]);
  });

  /** Several chunks all describe to the same thing; repeating it is worse than naming one file. */
  it("collapses several bundles into one mention", () => {
    expect(filesFor([
      "https://blot.dev/_next/static/chunks/9160-20d9f40764528c46.js",
      "https://blot.dev/_next/static/chunks/4471-aa11bb22cc33dd44.js",
    ])).toEqual(["your own app code"]);
  });

  it("keeps the actionable one alongside it", () => {
    expect(filesFor([
      "https://blot.dev/_next/static/chunks/9160-20d9f40764528c46.js",
      "https://connect.facebook.net/en_US/sdk.js",
    ])).toEqual(["your own app code", "sdk.js"]);
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";

// In-memory mock Supabase admin client. The cache module imports
// `createAdminClient` from "@/services/database/admin"; replace it with one
// that exposes the chainable API the cache code actually uses.
const tableData = new Map(); // cache_key → row

function buildMockClient() {
  return {
    from(table) {
      if (table !== "funnel_estimate_cache") {
        throw new Error(`unexpected table in test: ${table}`);
      }
      return {
        select() {
          return {
            eq(_col, key) {
              return {
                async maybeSingle() {
                  const row = tableData.get(key);
                  return { data: row || null, error: null };
                },
              };
            },
          };
        },
        async upsert(row, _opts) {
          // UPDATE-on-conflict: matches production writeCache behavior.
          // An expired row in the table gets refreshed by the next writer.
          tableData.set(row.cache_key, row);
          return { error: null };
        },
      };
    },
  };
}

vi.mock("@/services/database/admin", () => ({
  createAdminClient: () => buildMockClient(),
}));

import {
  bucketPrice,
  bucketAov,
  seasonQuarter,
  bucketSocial,
  bucketDomainAge,
  bucketPixelState,
  sortedUpper,
  snapTo10,
  canonicalBucket,
  computeCacheKey,
  readCache,
  writeCache,
  FUNNEL_CACHE_SCHEMA_VER,
  FULL_METRICS,
} from "../funnelEstimateCache";

beforeEach(() => {
  tableData.clear();
});

// ── Pure bucketing helpers ───────────────────────────────────────────────

describe("bucketPrice / bucketAov", () => {
  it("maps null/zero/negative to unknown", () => {
    expect(bucketPrice(null)).toBe("unknown");
    expect(bucketPrice(0)).toBe("unknown");
    expect(bucketPrice(-100)).toBe("unknown");
    expect(bucketAov(null)).toBe("unknown");
  });

  it("maps cents to 5 brackets", () => {
    expect(bucketPrice(1000)).toBe("0_25");      // $10
    expect(bucketPrice(4000)).toBe("25_75");      // $40
    expect(bucketPrice(15000)).toBe("75_200");    // $150
    expect(bucketPrice(60000)).toBe("200_1000");  // $600
    expect(bucketPrice(150000)).toBe("1000_plus");// $1500
  });

  it("boundaries fall on the lower bucket", () => {
    expect(bucketPrice(2500)).toBe("25_75");      // $25 boundary
    expect(bucketPrice(7500)).toBe("75_200");     // $75 boundary
    expect(bucketPrice(100000)).toBe("1000_plus");// $1000 boundary
  });
});

describe("seasonQuarter", () => {
  it("Q1-Q4 by month", () => {
    expect(seasonQuarter("2026-01-15")).toBe("Q1");
    expect(seasonQuarter("2026-03-31")).toBe("Q1");
    expect(seasonQuarter("2026-04-01")).toBe("Q2");
    expect(seasonQuarter("2026-06-30")).toBe("Q2");
    expect(seasonQuarter("2026-07-01")).toBe("Q3");
    expect(seasonQuarter("2026-09-30")).toBe("Q3");
    expect(seasonQuarter("2026-10-01")).toBe("Q4");
    expect(seasonQuarter("2026-12-31")).toBe("Q4");
  });

  it("returns null on invalid / missing date", () => {
    expect(seasonQuarter(null)).toBeNull();
    expect(seasonQuarter("not-a-date")).toBeNull();
    expect(seasonQuarter(undefined)).toBeNull();
  });
});

describe("bucketSocial — tri-state", () => {
  it("true / 'yes' → yes", () => {
    expect(bucketSocial(true)).toBe("yes");
    expect(bucketSocial("yes")).toBe("yes");
  });

  it("false / 'no' → no", () => {
    expect(bucketSocial(false)).toBe("no");
    expect(bucketSocial("no")).toBe("no");
  });

  it("null / undefined / 'unknown' / anything else → unknown", () => {
    expect(bucketSocial(null)).toBe("unknown");
    expect(bucketSocial(undefined)).toBe("unknown");
    expect(bucketSocial("unknown")).toBe("unknown");
    expect(bucketSocial(0)).toBe("unknown");
    expect(bucketSocial("")).toBe("unknown");
  });
});

describe("bucketDomainAge", () => {
  it("4 tiers with explicit unknown", () => {
    expect(bucketDomainAge(30)).toBe("new");          // <90d
    expect(bucketDomainAge(180)).toBe("young");        // <1y
    expect(bucketDomainAge(700)).toBe("established");  // <3y
    expect(bucketDomainAge(2000)).toBe("mature");      // ≥3y
  });

  it("null / non-numeric / 'unknown' string → unknown", () => {
    expect(bucketDomainAge(null)).toBe("unknown");
    expect(bucketDomainAge(undefined)).toBe("unknown");
    expect(bucketDomainAge("unknown")).toBe("unknown");
    expect(bucketDomainAge(NaN)).toBe("unknown");
  });
});

describe("bucketPixelState — explicit unknown for not-connected", () => {
  it("null → unknown (NOT cold)", () => {
    expect(bucketPixelState(null)).toBe("unknown");
    expect(bucketPixelState(undefined)).toBe("unknown");
    expect(bucketPixelState("unknown")).toBe("unknown");
  });

  it("0 → cold (verified zero events)", () => {
    expect(bucketPixelState(0)).toBe("cold");
  });

  it("learning phase boundaries", () => {
    expect(bucketPixelState(49)).toBe("cold");
    expect(bucketPixelState(50)).toBe("warming");
    expect(bucketPixelState(499)).toBe("warming");
    expect(bucketPixelState(500)).toBe("warm");
    expect(bucketPixelState(10000)).toBe("warm");
  });
});

describe("sortedUpper", () => {
  it("uppercases and sorts deterministically", () => {
    expect(sortedUpper(["us", "ca"])).toEqual(["CA", "US"]);
    expect(sortedUpper(["CA", "us"])).toEqual(["CA", "US"]);
    expect(sortedUpper(["us "])).toEqual(["US"]);
  });

  it("filters non-strings and empties", () => {
    expect(sortedUpper(["us", null, "", "uk"])).toEqual(["UK", "US"]);
    expect(sortedUpper(null)).toEqual([]);
    expect(sortedUpper(undefined)).toEqual([]);
  });
});

describe("snapTo10", () => {
  it("snaps to nearest 10-mile bin", () => {
    expect(snapTo10(50)).toBe(50);
    expect(snapTo10(53)).toBe(50);
    expect(snapTo10(55)).toBe(60);   // round-half-to-even / standard rounding
    expect(snapTo10(57)).toBe(60);
    expect(snapTo10(50.0001)).toBe(50);
  });

  it("null / non-finite → null", () => {
    expect(snapTo10(null)).toBeNull();
    expect(snapTo10(undefined)).toBeNull();
    expect(snapTo10(NaN)).toBeNull();
    expect(snapTo10(Infinity)).toBeNull();
  });
});

// ── canonicalBucket + computeCacheKey ───────────────────────────────────

const PRODUCT = {
  industry: "Sports & Fitness",
  type: "physical_product",
  price_cents: 60000,
  aov_cents: 75000,
};
const INTENT = {
  planned_audience_role: "cold",
  planned_geo: { countries: ["US"], radius_miles: 50 },
  planned_optimization_event: "PURCHASE",
  current_iso_date: "2026-05-15",
};
const BRAND = {
  recognition_signal: "new",
  has_social_presence: "unknown",
  domain_age_days: "unknown",
};
const PIXEL = { event_count_lifetime: null };

describe("canonicalBucket", () => {
  it("same inputs → same bucket", () => {
    const a = canonicalBucket({ product: PRODUCT, intent: INTENT, brand: BRAND, pixel: PIXEL });
    const b = canonicalBucket({ product: PRODUCT, intent: INTENT, brand: BRAND, pixel: PIXEL });
    expect(a).toEqual(b);
  });

  it("includes schema_ver so bumping invalidates cache", () => {
    const b = canonicalBucket({ product: PRODUCT, intent: INTENT, brand: BRAND, pixel: PIXEL });
    expect(b.schema_ver).toBe(FUNNEL_CACHE_SCHEMA_VER);
  });

  it("country case + order don't affect bucket", () => {
    const a = canonicalBucket({
      product: PRODUCT, intent: INTENT, brand: BRAND, pixel: PIXEL,
    });
    const b = canonicalBucket({
      product: PRODUCT,
      intent: { ...INTENT, planned_geo: { countries: ["us"], radius_miles: 50 } },
      brand: BRAND, pixel: PIXEL,
    });
    expect(a.geo_countries).toEqual(b.geo_countries);
  });

  it("radius float noise absorbs into 10-mile bin", () => {
    const a = canonicalBucket({
      product: PRODUCT, intent: INTENT, brand: BRAND, pixel: PIXEL,
    });
    const b = canonicalBucket({
      product: PRODUCT,
      intent: { ...INTENT, planned_geo: { countries: ["US"], radius_miles: 50.00001 } },
      brand: BRAND, pixel: PIXEL,
    });
    expect(a.geo_radius_bin).toBe(b.geo_radius_bin);
  });

  it("stub fields all bucket to 'unknown' by default", () => {
    const b = canonicalBucket({
      product: PRODUCT, intent: INTENT,
      brand: { recognition_signal: null },
      pixel: {},
    });
    expect(b.has_social).toBe("unknown");
    expect(b.domain_age_bucket).toBe("unknown");
    expect(b.pixel_state).toBe("unknown");
    expect(b.brand_recognition).toBe("unknown");
  });

  it("different price → different bucket", () => {
    const a = canonicalBucket({ product: PRODUCT, intent: INTENT, brand: BRAND, pixel: PIXEL });
    const b = canonicalBucket({
      product: { ...PRODUCT, price_cents: 1500 },
      intent: INTENT, brand: BRAND, pixel: PIXEL,
    });
    expect(a.price_bracket).not.toBe(b.price_bracket);
  });

  it("different season → different bucket", () => {
    const may = canonicalBucket({ product: PRODUCT, intent: INTENT, brand: BRAND, pixel: PIXEL });
    const dec = canonicalBucket({
      product: PRODUCT,
      intent: { ...INTENT, current_iso_date: "2026-12-15" },
      brand: BRAND, pixel: PIXEL,
    });
    expect(may.season_quarter).not.toBe(dec.season_quarter);
  });

  it("partial metrics → distinct bucket from full", () => {
    const full = canonicalBucket({ product: PRODUCT, intent: INTENT, brand: BRAND, pixel: PIXEL });
    const partial = canonicalBucket({
      product: PRODUCT, intent: INTENT, brand: BRAND, pixel: PIXEL,
      metrics: ["cvr"],
    });
    expect(full.metrics).not.toBe(partial.metrics);
  });
});

describe("computeCacheKey", () => {
  it("identical buckets → identical keys", () => {
    const bucket = canonicalBucket({ product: PRODUCT, intent: INTENT, brand: BRAND, pixel: PIXEL });
    expect(computeCacheKey(bucket)).toBe(computeCacheKey(bucket));
  });

  it("different buckets → different keys", () => {
    const a = canonicalBucket({ product: PRODUCT, intent: INTENT, brand: BRAND, pixel: PIXEL });
    const b = canonicalBucket({
      product: PRODUCT,
      intent: { ...INTENT, planned_audience_role: "retention" },
      brand: BRAND, pixel: PIXEL,
    });
    expect(computeCacheKey(a)).not.toBe(computeCacheKey(b));
  });

  it("returns a hex string (sha256)", () => {
    const bucket = canonicalBucket({ product: PRODUCT, intent: INTENT, brand: BRAND, pixel: PIXEL });
    const key = computeCacheKey(bucket);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
  });
});

// ── readCache / writeCache (against in-memory mock) ──────────────────────

const SAMPLE_OUTPUT = {
  declined: false,
  cpm_cents: { low: 1000, mid: 1500, high: 2200, confidence: "moderate", sources: [{ name: "WS 2025", year: 2025 }] },
  ctr_pct: null, cvr_pct: null,
  reasoning: "test", caveats: [],
};

describe("readCache / writeCache", () => {
  it("miss returns null", async () => {
    const bucket = canonicalBucket({ product: PRODUCT, intent: INTENT, brand: BRAND, pixel: PIXEL });
    expect(await readCache("pure_recall", bucket)).toBeNull();
  });

  it("write then read round-trips the output", async () => {
    const bucket = canonicalBucket({ product: PRODUCT, intent: INTENT, brand: BRAND, pixel: PIXEL });
    await writeCache("pure_recall", bucket, SAMPLE_OUTPUT);
    const hit = await readCache("pure_recall", bucket);
    expect(hit).not.toBeNull();
    expect(hit.output).toEqual(SAMPLE_OUTPUT);
    expect(hit.cache_key).toMatch(/^[0-9a-f]{64}$/);
  });

  it("kind isolation: pure_recall and grounded don't collide on same bucket", async () => {
    const bucket = canonicalBucket({ product: PRODUCT, intent: INTENT, brand: BRAND, pixel: PIXEL });
    await writeCache("pure_recall", bucket, { ...SAMPLE_OUTPUT, reasoning: "pure" });
    // Same bucket, but reading as `grounded` — the table is keyed on
    // cache_key alone, so today they SHARE a cache_key. To isolate kinds
    // properly we filter by kind on read and write under the same key
    // but with kind stamped on the row. readCache checks kind matches.
    const hit = await readCache("grounded", bucket);
    expect(hit).toBeNull();
  });

  it("expired entry returns null", async () => {
    const bucket = canonicalBucket({ product: PRODUCT, intent: INTENT, brand: BRAND, pixel: PIXEL });
    await writeCache("pure_recall", bucket, SAMPLE_OUTPUT);
    // Manipulate the mock store to backdate expires_at.
    const cacheKey = computeCacheKey(bucket);
    const row = tableData.get(cacheKey);
    row.expires_at = new Date(Date.now() - 1000).toISOString();
    expect(await readCache("pure_recall", bucket)).toBeNull();
  });

  it("schema_ver mismatch returns null (kill switch)", async () => {
    const bucket = canonicalBucket({ product: PRODUCT, intent: INTENT, brand: BRAND, pixel: PIXEL });
    await writeCache("pure_recall", bucket, SAMPLE_OUTPUT);
    const cacheKey = computeCacheKey(bucket);
    const row = tableData.get(cacheKey);
    row.schema_ver = FUNNEL_CACHE_SCHEMA_VER + 999;
    expect(await readCache("pure_recall", bucket)).toBeNull();
  });

  it("concurrent writes: second write overwrites (UPDATE-on-conflict)", async () => {
    // Previous behavior was ignoreDuplicates (first write wins). That caused
    // expired rows to never refresh — every chat turn re-paid the LLM cost.
    // Production now uses plain upsert; the second write wins. Functionally
    // equivalent for concurrent cold-miss writers (same bucket → same data
    // class), but critical for the expiry-refresh path tested below.
    const bucket = canonicalBucket({ product: PRODUCT, intent: INTENT, brand: BRAND, pixel: PIXEL });
    await writeCache("pure_recall", bucket, { ...SAMPLE_OUTPUT, reasoning: "first" });
    await writeCache("pure_recall", bucket, { ...SAMPLE_OUTPUT, reasoning: "second" });
    const hit = await readCache("pure_recall", bucket);
    expect(hit.output.reasoning).toBe("second");
  });

  it("expired row gets refreshed on next write (no perpetual-MISS loop)", async () => {
    const bucket = canonicalBucket({ product: PRODUCT, intent: INTENT, brand: BRAND, pixel: PIXEL });
    // Seed an expired row.
    await writeCache("pure_recall", bucket, { ...SAMPLE_OUTPUT, reasoning: "stale" });
    const cacheKey = computeCacheKey(bucket);
    tableData.get(cacheKey).expires_at = new Date(Date.now() - 1000).toISOString();
    // Read should miss (expired).
    expect(await readCache("pure_recall", bucket)).toBeNull();
    // Next write must refresh the row, not silently no-op.
    await writeCache("pure_recall", bucket, { ...SAMPLE_OUTPUT, reasoning: "fresh" });
    const hit = await readCache("pure_recall", bucket);
    expect(hit).not.toBeNull();
    expect(hit.output.reasoning).toBe("fresh");
  });
});

describe("FULL_METRICS export", () => {
  it("exposes [cpm, ctr, cvr]", () => {
    expect(FULL_METRICS).toEqual(["cpm", "ctr", "cvr"]);
  });
});

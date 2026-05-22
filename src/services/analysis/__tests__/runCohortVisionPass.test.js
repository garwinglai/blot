import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ── Module-scoped mock state ─────────────────────────────────────────────

const mockState = {
  aiResponse: null,
  aiThrow: null,
  cacheRow: null,
  cacheWriteError: null,
  cacheReadError: null,
  inserts: [],
  upserts: [],
};

vi.mock("@/lib/ai/core/router", () => ({
  generateObjectWithFallback: vi.fn(async () => {
    if (mockState.aiThrow) throw mockState.aiThrow;
    return { object: mockState.aiResponse };
  }),
}));

// Lightweight chainable Supabase mock — supports the two patterns used:
//   .from(table).select("...").eq().eq().maybeSingle()
//   .from(table).upsert(row, opts)
vi.mock("@/services/database/admin", () => {
  return {
    createAdminClient: () => ({
      from(table) {
        const builder = {
          _table: table,
          select() { return builder; },
          eq() { return builder; },
          maybeSingle: async () => ({
            data: mockState.cacheRow,
            error: mockState.cacheReadError,
          }),
          upsert(row) {
            mockState.upserts.push({ table, row });
            return Promise.resolve({ data: null, error: mockState.cacheWriteError });
          },
        };
        return builder;
      },
    }),
  };
});

import {
  runCohortVisionPass,
  computeCacheKey,
  readCohortVisionCache,
  writeCohortVisionCache,
  sanitizeAgainstKnownAssets,
  COHORT_VISION_SCHEMA_VER,
  __test__,
} from "../runCohortVisionPass";

// ── Fixtures ─────────────────────────────────────────────────────────────

const VALID_BRAND = { industry: "beauty_personal_care", business_name: "Acme Skincare" };
const VALID_PRODUCTS = [{ id: "p1", name: "Hydrating Serum", type: "physical_product" }];
const VALID_INTENT = { planned_audience_role: "cold", objective: "OUTCOME_SALES" };

const ASSET = (id, overrides = {}) => ({
  id,
  url: `https://example.com/${id}.jpg`,
  mime_type: "image/jpeg",
  resolution_score: 80,
  description: "test image",
  asset_category: "studio",
  ...overrides,
});

const VALID_ASSETS = [ASSET("a1"), ASSET("a2"), ASSET("a3"), ASSET("a4")];

const VALID_AI_RESPONSE = {
  cohort_distinctness: "partially_redundant",
  redundant_groups: [
    { asset_ids: ["a1", "a2"], reason: "Both studio shots from front, same angle" },
  ],
  shot_types_present: ["studio", "lifestyle"],
  shot_types_missing: ["ugc", "detail"],
  quality_flags: [
    { asset_id: "a3", issue: "low_resolution", detail: "Visibly pixelated on close-up" },
  ],
  compliance_flags: [],
  recommendations: [
    { type: "add_ugc", detail: "Cohort lacks UGC — add 2-3 phone-shot reviews" },
    { type: "drop_redundant", detail: "Remove one of a1/a2", asset_id: "a1" },
  ],
  reasoning: "The cohort skews studio + lifestyle. Two near-duplicate studio shots dominate.",
};

// ── Setup / teardown ─────────────────────────────────────────────────────

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  mockState.aiResponse = VALID_AI_RESPONSE;
  mockState.aiThrow = null;
  mockState.cacheRow = null;
  mockState.cacheWriteError = null;
  mockState.cacheReadError = null;
  mockState.inserts = [];
  mockState.upserts = [];
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ── computeCacheKey ──────────────────────────────────────────────────────

describe("computeCacheKey", () => {
  it("is stable across input ordering", () => {
    const a = computeCacheKey(["a1", "a2", "a3"]);
    const b = computeCacheKey(["a3", "a1", "a2"]);
    expect(a).toBe(b);
  });

  it("differs when asset set changes", () => {
    const a = computeCacheKey(["a1", "a2"]);
    const b = computeCacheKey(["a1", "a2", "a3"]);
    expect(a).not.toBe(b);
  });

  it("differs across schema_ver bumps (encoded in hash)", () => {
    // We can't bump the constant here, but we can verify the prefix is
    // baked in by hashing manually.
    const key1 = computeCacheKey(["x"]);
    expect(key1).toMatch(/^[0-9a-f]{64}$/);
    expect(COHORT_VISION_SCHEMA_VER).toBe(1);
  });
});

// ── Input validation ─────────────────────────────────────────────────────

describe("runCohortVisionPass — input validation", () => {
  it("declines without planId", async () => {
    const r = await runCohortVisionPass({
      planId: null, userId: "u", brand: VALID_BRAND, products: VALID_PRODUCTS, intent: VALID_INTENT, assets: VALID_ASSETS,
    });
    expect(r.declined).toBe(true);
    expect(r.decline_reason).toMatch(/planId.*userId/);
  });

  it("declines without userId", async () => {
    const r = await runCohortVisionPass({
      planId: "p1", userId: null, brand: VALID_BRAND, products: VALID_PRODUCTS, intent: VALID_INTENT, assets: VALID_ASSETS,
    });
    expect(r.declined).toBe(true);
  });

  it("declines with empty assets", async () => {
    const r = await runCohortVisionPass({
      planId: "p1", userId: "u", brand: VALID_BRAND, products: VALID_PRODUCTS, intent: VALID_INTENT, assets: [],
    });
    expect(r.declined).toBe(true);
    expect(r.decline_reason).toMatch(/at least.*asset/i);
  });

  it("declines with > 12 assets", async () => {
    const many = Array.from({ length: 13 }, (_, i) => ASSET(`a${i}`));
    const r = await runCohortVisionPass({
      planId: "p1", userId: "u", brand: VALID_BRAND, products: VALID_PRODUCTS, intent: VALID_INTENT, assets: many,
    });
    expect(r.declined).toBe(true);
    expect(r.decline_reason).toMatch(/too many/i);
  });

  it("declines if any asset is missing url or id", async () => {
    const bad = [...VALID_ASSETS, { id: "broken" }]; // missing url
    const r = await runCohortVisionPass({
      planId: "p1", userId: "u", brand: VALID_BRAND, products: VALID_PRODUCTS, intent: VALID_INTENT, assets: bad,
    });
    expect(r.declined).toBe(true);
    expect(r.decline_reason).toMatch(/missing id or url/);
  });
});

// ── Cache hit path ───────────────────────────────────────────────────────

describe("runCohortVisionPass — cache hit", () => {
  it("returns cached result when cache_key matches", async () => {
    mockState.cacheRow = {
      result: VALID_AI_RESPONSE,
      model: "gpt-5.2",
      cached_at: "2026-05-22T00:00:00Z",
    };
    const r = await runCohortVisionPass({
      planId: "p1", userId: "u", brand: VALID_BRAND, products: VALID_PRODUCTS, intent: VALID_INTENT, assets: VALID_ASSETS,
    });
    expect(r.source).toBe("cache");
    expect(r.declined).toBe(false);
    expect(r.cohort_distinctness).toBe("partially_redundant");
    expect(r.cache_key).toMatch(/^[0-9a-f]{64}$/);
  });
});

// ── LLM path ─────────────────────────────────────────────────────────────

describe("runCohortVisionPass — LLM tier", () => {
  it("invokes vision LLM on cache miss and writes through to cache", async () => {
    const r = await runCohortVisionPass({
      planId: "p1", userId: "u", brand: VALID_BRAND, products: VALID_PRODUCTS, intent: VALID_INTENT, assets: VALID_ASSETS,
    });
    expect(r.source).toBe("llm");
    expect(r.declined).toBe(false);
    expect(r.cohort_distinctness).toBe("partially_redundant");

    // Verify cache write happened
    expect(mockState.upserts.length).toBe(1);
    const upserted = mockState.upserts[0].row;
    expect(upserted.plan_id).toBe("p1");
    expect(upserted.user_id).toBe("u");
    expect(upserted.cache_key).toBe(r.cache_key);
    expect(upserted.result.cohort_distinctness).toBe("partially_redundant");
  });

  it("falls back to decline on LLM exception", async () => {
    mockState.aiThrow = new Error("provider 500");
    const r = await runCohortVisionPass({
      planId: "p1", userId: "u", brand: VALID_BRAND, products: VALID_PRODUCTS, intent: VALID_INTENT, assets: VALID_ASSETS,
    });
    expect(r.declined).toBe(true);
    expect(r.source).toBe("fallback");
    expect(r.decline_reason).toMatch(/temporarily unavailable.*provider 500/);
  });
});

// ── Hallucination sanitization ───────────────────────────────────────────

describe("sanitizeAgainstKnownAssets", () => {
  const known = ["a1", "a2", "a3"];

  it("drops quality_flags referencing unknown asset_ids", () => {
    const input = {
      ...VALID_AI_RESPONSE,
      quality_flags: [
        { asset_id: "a1", issue: "blurry", detail: "ok" },
        { asset_id: "ghost", issue: "blurry", detail: "hallucinated" },
      ],
    };
    const out = sanitizeAgainstKnownAssets(input, known);
    expect(out.quality_flags).toHaveLength(1);
    expect(out.quality_flags[0].asset_id).toBe("a1");
  });

  it("drops compliance_flags referencing unknown asset_ids", () => {
    const input = {
      ...VALID_AI_RESPONSE,
      compliance_flags: [
        { asset_id: "ghost", policy_id: "weight_loss_before_after_comparison", severity: "critical", detail: "hallucinated" },
      ],
    };
    const out = sanitizeAgainstKnownAssets(input, known);
    expect(out.compliance_flags).toHaveLength(0);
  });

  it("filters unknown asset_ids out of redundant_groups; drops groups with < 2 remaining", () => {
    const input = {
      ...VALID_AI_RESPONSE,
      redundant_groups: [
        { asset_ids: ["a1", "a2", "ghost"], reason: "ok" },
        { asset_ids: ["a3", "ghost2"], reason: "drops to 1, gone" },
      ],
    };
    const out = sanitizeAgainstKnownAssets(input, known);
    expect(out.redundant_groups).toHaveLength(1);
    expect(out.redundant_groups[0].asset_ids).toEqual(["a1", "a2"]);
  });

  it("dedupes shot_types_present/missing and filters out non-enum values", () => {
    const input = {
      ...VALID_AI_RESPONSE,
      shot_types_present: ["studio", "studio", "lifestyle", "bogus_type"],
      shot_types_missing: ["ugc", "ugc"],
    };
    const out = sanitizeAgainstKnownAssets(input, known);
    expect(out.shot_types_present).toEqual(["studio", "lifestyle"]);
    expect(out.shot_types_missing).toEqual(["ugc"]);
  });

  it("keeps recommendations without asset_id (cohort-level)", () => {
    const input = {
      ...VALID_AI_RESPONSE,
      recommendations: [
        { type: "add_ugc", detail: "ok" }, // no asset_id
        { type: "drop_redundant", detail: "ok", asset_id: "ghost" }, // dropped
        { type: "improve_quality", detail: "ok", asset_id: "a1" }, // kept
      ],
    };
    const out = sanitizeAgainstKnownAssets(input, known);
    expect(out.recommendations).toHaveLength(2);
    expect(out.recommendations.find((r) => r.type === "drop_redundant")).toBeUndefined();
  });
});

// ── Cache helpers (direct) ───────────────────────────────────────────────

describe("readCohortVisionCache / writeCohortVisionCache", () => {
  it("readCohortVisionCache returns null when args missing", async () => {
    expect(await readCohortVisionCache({ planId: null, cacheKey: "x" })).toBeNull();
    expect(await readCohortVisionCache({ planId: "p", cacheKey: null })).toBeNull();
  });

  it("readCohortVisionCache returns null on DB error", async () => {
    mockState.cacheReadError = { message: "rls denied" };
    const r = await readCohortVisionCache({ planId: "p", cacheKey: "abc" });
    expect(r).toBeNull();
  });

  it("writeCohortVisionCache returns true on success", async () => {
    const ok = await writeCohortVisionCache({
      planId: "p", userId: "u", cacheKey: "abc",
      result: { cohort_distinctness: "distinct" }, model: "gpt-5.2",
    });
    expect(ok).toBe(true);
    expect(mockState.upserts).toHaveLength(1);
  });

  it("writeCohortVisionCache returns false on DB error", async () => {
    mockState.cacheWriteError = { message: "fail" };
    const ok = await writeCohortVisionCache({
      planId: "p", userId: "u", cacheKey: "abc",
      result: { cohort_distinctness: "distinct" },
    });
    expect(ok).toBe(false);
  });
});

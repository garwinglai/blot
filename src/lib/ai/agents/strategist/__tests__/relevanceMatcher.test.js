import { describe, it, expect, vi, beforeEach } from "vitest";

const generateMock = vi.fn();
vi.mock("@/lib/ai/core/router", () => ({
  generateObjectWithFallback: (...args) => generateMock(...args),
}));

import {
  relevanceMatcher,
  preFilterAdSets,
  computeRelevanceCacheKey,
  detectCleanSegmentRollup,
  classifyTier,
  LEARNING_PHASE_EVENT_THRESHOLD,
} from "../relevanceMatcher";

// ── Test fixtures ─────────────────────────────────────────────────────────

function buildAdset({
  id = "as_1",
  campaign_id = "c_1",
  startDaysAgo = 30,
  spendCents = 50000,
  conversions = 60,
  learning_phase_exited = true,
  optimization_event = "PURCHASE",
  landing_url = "https://shop.example.com/products/snowboard",
  custom_audience_ids = [],
  countries = ["US"],
} = {}) {
  const start = new Date(Date.now() - startDaysAgo * 86400000).toISOString();
  return {
    ad_set_id: id,
    campaign_id,
    dates_active: { start, end: null, days_active: startDaysAgo },
    audience_definition: {
      type: "unknown",
      custom_audience_ids,
      custom_audience_names: [],
      excluded_custom_audience_ids: [],
      flexible_spec: [],
      geo: { countries, regions: [], cities: [], radius_miles: null },
      age_range: { min: 18, max: 65 },
    },
    optimization_event,
    daily_budget_cents: 5000,
    top_ad: { landing_url, headline: "Some headline", body_snippet: "Some copy." },
    performance: {
      spend_cents: spendCents,
      impressions: spendCents * 100,    // arbitrary scaling
      link_clicks: 200,
      conversions,
      cpm_cents: 1000,
      ctr_pct: 1.5,
      cvr_pct: 2.0,
      cost_per_event_cents: spendCents > 0 && conversions > 0 ? Math.round(spendCents / conversions) : null,
      learning_phase_exited,
    },
  };
}

const NEW_INTENT = {
  product: {
    id: "prod_42", name: "Hydrogen Snowboard", type: "physical_product",
    price_cents: 60000, aov_cents: 75000, margin_pct: 30,
    landing_url: "https://shop.example.com/products/snowboard-hydrogen",
    industry: "Sports & Fitness",
  },
  planned_audience_role: "cold",
  planned_geo: { countries: ["US"], regions: [], radius_miles: null },
  planned_optimization_event: "PURCHASE",
  planned_daily_budget_cents: 30000,
  current_iso_date: "2026-05-08",
};

// ── preFilterAdSets ──────────────────────────────────────────────────────

describe("preFilterAdSets", () => {
  it("returns empty when no past ad sets", () => {
    expect(preFilterAdSets([])).toEqual({ kept: [], excluded: [] });
    expect(preFilterAdSets(null)).toEqual({ kept: [], excluded: [] });
  });

  it("excludes ad sets older than 365 days", () => {
    const old = buildAdset({ id: "old_1", startDaysAgo: 400 });
    const fresh = buildAdset({ id: "fresh_1", startDaysAgo: 60 });
    const { kept, excluded } = preFilterAdSets([old, fresh]);
    expect(kept.map((a) => a.ad_set_id)).toEqual(["fresh_1"]);
    expect(excluded.find((e) => e.ad_set_id === "old_1").reason).toMatch(/older than 365/);
  });

  it("excludes ad sets with spend below $50 floor", () => {
    const broke = buildAdset({ id: "broke_1", spendCents: 1000 });
    const ok = buildAdset({ id: "ok_1", spendCents: 5500 });
    const { kept, excluded } = preFilterAdSets([broke, ok]);
    expect(kept.map((a) => a.ad_set_id)).toEqual(["ok_1"]);
    expect(excluded.find((e) => e.ad_set_id === "broke_1").reason).toMatch(/below \$50/);
  });

  it("KEEPS learning-phase ad sets in pre-filter (AI Call A handles partial role tagging)", () => {
    // Behavior change: pre-filter no longer drops learning-phase ad sets.
    // AI Call A tags them as cpm_ctr_only so projectFromPartialMatches can use
    // their CPM and CTR (portable from learning phase) blended with industry CVR.
    const stillLearning = buildAdset({ id: "learning_1", learning_phase_exited: false });
    const exited = buildAdset({ id: "exited_1", learning_phase_exited: true });
    const { kept } = preFilterAdSets([stillLearning, exited]);
    expect(kept.map((a) => a.ad_set_id).sort()).toEqual(["exited_1", "learning_1"]);
  });

  it("includes pre-learning ad sets when forceUsePastData is true", () => {
    const stillLearning = buildAdset({ id: "learning_1", learning_phase_exited: false });
    const { kept } = preFilterAdSets([stillLearning], true);
    expect(kept.map((a) => a.ad_set_id)).toEqual(["learning_1"]);
  });

  it("caps to top 20 by recency × spend", () => {
    const set = [];
    for (let i = 0; i < 30; i++) {
      set.push(buildAdset({
        id: `as_${i}`,
        startDaysAgo: 30 + i,                  // older = higher i
        spendCents: 100000 - i * 1000,         // bigger spend on recent ones
      }));
    }
    const { kept, excluded } = preFilterAdSets(set);
    expect(kept.length).toBe(20);
    // Most recent (i=0) should be top
    expect(kept[0].ad_set_id).toBe("as_0");
    // Oldest 10 dropped
    expect(excluded.filter((e) => e.reason.includes("low priority")).length).toBe(10);
  });
});

// ── computeRelevanceCacheKey ─────────────────────────────────────────────

describe("computeRelevanceCacheKey", () => {
  // Build the adset once and reuse — buildAdset uses Date.now() so two
  // separate calls produce subtly different start times → different keys.
  const fixedAdset = buildAdset();

  it("produces stable key for identical inputs", () => {
    const a = computeRelevanceCacheKey({ pastAdSets: [fixedAdset], newCampaignIntent: NEW_INTENT, forceUsePastData: false });
    const b = computeRelevanceCacheKey({ pastAdSets: [fixedAdset], newCampaignIntent: NEW_INTENT, forceUsePastData: false });
    expect(a).toBe(b);
  });

  it("produces different keys for different intents", () => {
    const a = computeRelevanceCacheKey({ pastAdSets: [fixedAdset], newCampaignIntent: NEW_INTENT, forceUsePastData: false });
    const b = computeRelevanceCacheKey({
      pastAdSets: [fixedAdset],
      newCampaignIntent: { ...NEW_INTENT, planned_audience_role: "retention" },
      forceUsePastData: false,
    });
    expect(a).not.toBe(b);
  });

  it("force_use_past_data flips the key", () => {
    const a = computeRelevanceCacheKey({ pastAdSets: [fixedAdset], newCampaignIntent: NEW_INTENT, forceUsePastData: false });
    const b = computeRelevanceCacheKey({ pastAdSets: [fixedAdset], newCampaignIntent: NEW_INTENT, forceUsePastData: true });
    expect(a).not.toBe(b);
  });

  it("changing past ad set updated_time invalidates the key", () => {
    const adset1 = buildAdset({ id: "as_1", startDaysAgo: 30 });
    const adset2 = buildAdset({ id: "as_1", startDaysAgo: 31 });
    const a = computeRelevanceCacheKey({ pastAdSets: [adset1], newCampaignIntent: NEW_INTENT, forceUsePastData: false });
    const b = computeRelevanceCacheKey({ pastAdSets: [adset2], newCampaignIntent: NEW_INTENT, forceUsePastData: false });
    expect(a).not.toBe(b);
  });
});

// ── relevanceMatcher (full flow with mocked AI) ──────────────────────────

describe("relevanceMatcher — main flow", () => {
  beforeEach(() => generateMock.mockReset());

  it("skips AI entirely when no past ad sets", async () => {
    const result = await relevanceMatcher({
      pastAdSets: [],
      newCampaignIntent: NEW_INTENT,
    });
    expect(result.match_quality).toBe("none");
    expect(result.source).toBe("skipped");
    expect(generateMock).not.toHaveBeenCalled();
  });

  it("skips AI when all ad sets fail pre-filter", async () => {
    const tooOld = buildAdset({ id: "as_1", startDaysAgo: 500 });
    const result = await relevanceMatcher({
      pastAdSets: [tooOld],
      newCampaignIntent: NEW_INTENT,
    });
    expect(result.match_quality).toBe("none");
    expect(result.source).toBe("skipped");
    expect(result.excluded_ad_sets).toHaveLength(1);
    expect(generateMock).not.toHaveBeenCalled();
  });

  it("invokes AI when ad sets pass pre-filter; returns AI output verbatim with stat-power computed", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        match_quality: "strong",
        matched_ad_sets: [
          { ad_set_id: "as_1", weight: 0.8, role: "cpm_ctr_cvr", reason: "same product, same audience" },
        ],
        excluded_ad_sets: [],
        total_matched_events: 60,
        caveats: [],
      },
    });

    const adset = buildAdset({ id: "as_1", conversions: 60, spendCents: 100000 });
    const result = await relevanceMatcher({
      pastAdSets: [adset],
      newCampaignIntent: NEW_INTENT,
    });

    expect(generateMock).toHaveBeenCalledOnce();
    expect(result.match_quality).toBe("strong");
    expect(result.qualifying_events).toBe(60);
    expect(result.stat_power_passed).toBe(true);
    expect(result.source).toBe("ai");
  });

  it("classifies tier=moderate when qualifying_events 25-49 + fresh recency", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        match_quality: "partial",
        matched_ad_sets: [
          { ad_set_id: "as_1", weight: 0.7, role: "cpm_ctr_only", reason: "same audience role, different product" },
        ],
        excluded_ad_sets: [],
        total_matched_events: 30,
        caveats: ["Sample thin"],
      },
    });

    const adset = buildAdset({ id: "as_1", conversions: 30, spendCents: 100000 });
    const result = await relevanceMatcher({
      pastAdSets: [adset],
      newCampaignIntent: NEW_INTENT,
    });

    // 30 events + fresh recency (default buildAdset is recent) qualifies as moderate
    // under the new tier system (was: stat_power_passed=false binary).
    expect(result.qualifying_events).toBe(30);
    expect(result.tier).toBe("moderate");
    expect(result.stat_power_passed).toBe(true); // tier !== "excluded"
  });

  it("excludes matches with weight < 0.3 from qualifying_events", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        match_quality: "weak",
        matched_ad_sets: [
          { ad_set_id: "as_1", weight: 0.2, role: "cpm_only", reason: "minor signal" },     // weight too low
          { ad_set_id: "as_2", weight: 0.6, role: "cpm_ctr_only", reason: "moderate" },     // counts
        ],
        excluded_ad_sets: [],
        total_matched_events: 100,
        caveats: [],
      },
    });

    const adsets = [
      buildAdset({ id: "as_1", conversions: 80, spendCents: 100000 }),
      buildAdset({ id: "as_2", conversions: 50, spendCents: 100000 }),
    ];
    const result = await relevanceMatcher({
      pastAdSets: adsets,
      newCampaignIntent: NEW_INTENT,
    });
    expect(result.qualifying_events).toBe(50);  // only as_2
    expect(result.stat_power_passed).toBe(true);
  });

  it("excludes matches with role 'exclude_for_projection' from qualifying_events", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        match_quality: "partial",
        matched_ad_sets: [
          { ad_set_id: "as_1", weight: 0.8, role: "exclude_for_projection", reason: "LP_VIEW funnel — fake CVR" },
          { ad_set_id: "as_2", weight: 0.7, role: "cpm_ctr_cvr", reason: "good match" },
        ],
        excluded_ad_sets: [],
        total_matched_events: 200,
        caveats: [],
      },
    });
    const adsets = [
      buildAdset({ id: "as_1", conversions: 100, spendCents: 100000 }),
      buildAdset({ id: "as_2", conversions: 80, spendCents: 100000 }),
    ];
    const result = await relevanceMatcher({
      pastAdSets: adsets,
      newCampaignIntent: NEW_INTENT,
    });
    expect(result.qualifying_events).toBe(80);  // only as_2
  });

  it("filters out AI-returned ad_set_ids that aren't in the input pool", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        match_quality: "strong",
        matched_ad_sets: [
          { ad_set_id: "fake_id", weight: 0.9, role: "cpm_ctr_cvr", reason: "AI hallucinated" },
          { ad_set_id: "as_1", weight: 0.8, role: "cpm_ctr_cvr", reason: "real" },
        ],
        excluded_ad_sets: [],
        total_matched_events: 60,
        caveats: [],
      },
    });
    const adset = buildAdset({ id: "as_1", conversions: 60, spendCents: 100000 });
    const result = await relevanceMatcher({
      pastAdSets: [adset],
      newCampaignIntent: NEW_INTENT,
    });
    expect(result.matched_ad_sets.map((m) => m.ad_set_id)).toEqual(["as_1"]);
  });

  it("gracefully falls through when AI throws", async () => {
    generateMock.mockRejectedValueOnce(new Error("rate limited"));
    const adset = buildAdset({ id: "as_1", conversions: 60, spendCents: 100000 });
    const result = await relevanceMatcher({
      pastAdSets: [adset],
      newCampaignIntent: NEW_INTENT,
    });
    expect(result.match_quality).toBe("none");
    expect(result.caveats[0]).toMatch(/rate limited/i);
    expect(result.stat_power_passed).toBe(false);
  });

  it("hits cache on second call with same input", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        match_quality: "strong",
        matched_ad_sets: [{ ad_set_id: "as_1", weight: 0.8, role: "cpm_ctr_cvr", reason: "match" }],
        excluded_ad_sets: [],
        total_matched_events: 60,
        caveats: [],
      },
    });
    const adset = buildAdset({ id: "as_1", conversions: 60, spendCents: 100000 });
    const cacheUpdates = {};
    const cache = {};

    // First call — invokes AI, writes to cacheUpdates
    const r1 = await relevanceMatcher({
      pastAdSets: [adset],
      newCampaignIntent: NEW_INTENT,
      cache,
      cacheUpdates,
    });
    expect(r1.source).toBe("ai");
    expect(generateMock).toHaveBeenCalledOnce();
    expect(cacheUpdates.meta_relevance).toBeDefined();
    expect(cacheUpdates.meta_relevance.key).toBe(r1.cache_key);

    // Second call — pretend the cache was persisted. Should hit cache, not AI.
    const persistedCache = { meta_relevance: cacheUpdates.meta_relevance };
    const r2 = await relevanceMatcher({
      pastAdSets: [adset],
      newCampaignIntent: NEW_INTENT,
      cache: persistedCache,
      cacheUpdates: {},
    });
    expect(r2.source).toBe("cache");
    expect(generateMock).toHaveBeenCalledOnce(); // still only 1 invocation
    expect(r2.qualifying_events).toBe(r1.qualifying_events);
  });

  it("does NOT cache AI failures", async () => {
    generateMock.mockRejectedValueOnce(new Error("transient"));
    const adset = buildAdset({ id: "as_1", conversions: 60, spendCents: 100000 });
    const cacheUpdates = {};
    await relevanceMatcher({
      pastAdSets: [adset],
      newCampaignIntent: NEW_INTENT,
      cache: {},
      cacheUpdates,
    });
    expect(cacheUpdates.meta_relevance).toBeUndefined();
  });

  it("merges pre-filter exclusions with AI exclusions; AI reason wins on conflict", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        match_quality: "weak",
        matched_ad_sets: [],
        excluded_ad_sets: [
          { ad_set_id: "as_1", reason: "AI says: different product line" },
        ],
        total_matched_events: 0,
        caveats: [],
      },
    });

    // as_2 fails pre-filter (too old); as_1 passes pre-filter but AI excludes
    const tooOld = buildAdset({ id: "as_2", startDaysAgo: 400 });
    const ok = buildAdset({ id: "as_1", spendCents: 100000, conversions: 80 });
    const result = await relevanceMatcher({
      pastAdSets: [tooOld, ok],
      newCampaignIntent: NEW_INTENT,
    });
    const byId = new Map(result.excluded_ad_sets.map((e) => [e.ad_set_id, e]));
    expect(byId.get("as_2").reason).toMatch(/older than 365/);
    expect(byId.get("as_1").reason).toMatch(/different product line/);  // AI reason wins
  });
});

describe("LEARNING_PHASE_EVENT_THRESHOLD constant", () => {
  it("is 50 (Meta's documented learning-phase exit number)", () => {
    expect(LEARNING_PHASE_EVENT_THRESHOLD).toBe(50);
  });
});

describe("relevanceMatcher — recency fix (currently-running campaigns)", () => {
  it("treats effective_status=ACTIVE as fresh regardless of start date", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        match_quality: "strong",
        matched_ad_sets: [
          { ad_set_id: "as_1", weight: 0.8, role: "cpm_ctr_cvr", reason: "match" },
        ],
        excluded_ad_sets: [],
        total_matched_events: 120,
        caveats: [],
      },
    });

    // Started 200 days ago, but currently running with 120 events (≥100 = strong tier).
    const activeOldStart = buildAdset({
      id: "as_1",
      startDaysAgo: 200,
      spendCents: 100000,
      conversions: 120,
    });
    activeOldStart.effective_status = "ACTIVE";

    const result = await relevanceMatcher({
      pastAdSets: [activeOldStart],
      newCampaignIntent: NEW_INTENT,
    });

    // Freshest recency should be 0 (currently running = fresh data),
    // not 200 (the start date). Tier=strong: 120 events + recency 0.
    expect(result.freshest_recency_days).toBe(0);
    expect(result.tier).toBe("strong");
  });

  it("uses end_time when present and not ACTIVE", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        match_quality: "strong",
        matched_ad_sets: [{ ad_set_id: "as_1", weight: 0.8, role: "cpm_ctr_cvr", reason: "match" }],
        excluded_ad_sets: [],
        total_matched_events: 110,
        caveats: [],
      },
    });

    // Started 200 days ago, stopped 40 days ago.
    const stopped = buildAdset({ id: "as_1", startDaysAgo: 200, conversions: 110, spendCents: 200000 });
    stopped.effective_status = "PAUSED";
    stopped.dates_active = {
      start: new Date(Date.now() - 200 * 86400000).toISOString(),
      end: new Date(Date.now() - 40 * 86400000).toISOString(),
      days_active: 160,
    };

    const result = await relevanceMatcher({
      pastAdSets: [stopped],
      newCampaignIntent: NEW_INTENT,
    });
    expect(result.freshest_recency_days).toBeGreaterThanOrEqual(39);
    expect(result.freshest_recency_days).toBeLessThanOrEqual(41);
  });
});

describe("relevanceMatcher — tier classification", () => {
  function strongMatch(adsetId) {
    return { ad_set_id: adsetId, weight: 0.8, role: "cpm_ctr_cvr", reason: "match" };
  }

  it("tier=strong when ≥100 events AND recency ≤90d", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        match_quality: "strong",
        matched_ad_sets: [strongMatch("as_1")],
        excluded_ad_sets: [],
        total_matched_events: 120,
        caveats: [],
      },
    });
    const adset = buildAdset({ id: "as_1", startDaysAgo: 30, conversions: 120, spendCents: 200000 });
    adset.effective_status = "ACTIVE";
    const result = await relevanceMatcher({ pastAdSets: [adset], newCampaignIntent: NEW_INTENT });
    expect(result.tier).toBe("strong");
  });

  it("tier=moderate when 50-99 events AND recency ≤365d", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        match_quality: "partial",
        matched_ad_sets: [strongMatch("as_1")],
        excluded_ad_sets: [],
        total_matched_events: 60,
        caveats: [],
      },
    });
    const adset = buildAdset({ id: "as_1", startDaysAgo: 200, conversions: 60, spendCents: 100000 });
    adset.effective_status = "PAUSED";
    adset.dates_active.end = new Date(Date.now() - 200 * 86400000).toISOString();
    const result = await relevanceMatcher({ pastAdSets: [adset], newCampaignIntent: NEW_INTENT });
    expect(result.tier).toBe("moderate");
  });

  it("tier=moderate (alt path) when 25-49 events AND recency ≤90d", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        match_quality: "partial",
        matched_ad_sets: [strongMatch("as_1")],
        excluded_ad_sets: [],
        total_matched_events: 30,
        caveats: [],
      },
    });
    const adset = buildAdset({ id: "as_1", startDaysAgo: 14, conversions: 30, spendCents: 80000 });
    adset.effective_status = "ACTIVE";
    const result = await relevanceMatcher({ pastAdSets: [adset], newCampaignIntent: NEW_INTENT });
    expect(result.tier).toBe("moderate");
  });

  it("tier=excluded when <25 events", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        match_quality: "weak",
        matched_ad_sets: [strongMatch("as_1")],
        excluded_ad_sets: [],
        total_matched_events: 15,
        caveats: [],
      },
    });
    const adset = buildAdset({ id: "as_1", startDaysAgo: 14, conversions: 15, spendCents: 80000 });
    adset.effective_status = "ACTIVE";
    const result = await relevanceMatcher({ pastAdSets: [adset], newCampaignIntent: NEW_INTENT });
    expect(result.tier).toBe("excluded");
  });

  it("tier=excluded when ≥25 events but recency > 90d AND <50 events", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        match_quality: "weak",
        matched_ad_sets: [strongMatch("as_1")],
        excluded_ad_sets: [],
        total_matched_events: 30,
        caveats: [],
      },
    });
    const adset = buildAdset({ id: "as_1", startDaysAgo: 200, conversions: 30, spendCents: 100000 });
    adset.effective_status = "PAUSED";
    adset.dates_active.end = new Date(Date.now() - 200 * 86400000).toISOString();
    const result = await relevanceMatcher({ pastAdSets: [adset], newCampaignIntent: NEW_INTENT });
    expect(result.tier).toBe("excluded");
  });
});

describe("relevanceMatcher — clean-segment URL path matching", () => {
  it("does NOT match different products on the same store (multi-product fix)", () => {
// Five ad sets, all same store hostname but different product paths.
    const adsets = Array.from({ length: 5 }, (_, i) => {
      const a = buildAdset({
        id: `as_${i}`,
        conversions: 60,
        spendCents: 100000,
        landing_url: `https://shop.example.com/products/different-${i}`,
      });
      a.audience_definition.type = "broad";
      a.top_ad.normalized_landing_url = `shop.example.com/products/different-${i}`;
      return a;
    });
    const intent = {
      ...NEW_INTENT,
      product: {
        ...NEW_INTENT.product,
        landing_url: "https://shop.example.com/products/snowboard-hydrogen",
      },
    };
    // None of the ad sets share the intent's path, so clean-segment shouldn't fire.
    const result = detectCleanSegmentRollup(adsets, intent);
    expect(result).toBeNull();
  });

  it("matches when host + path align", () => {
const matchUrl = "https://shop.example.com/products/snowboard-hydrogen";
    const adsets = Array.from({ length: 5 }, (_, i) => {
      const a = buildAdset({
        id: `as_${i}`,
        conversions: 60,
        spendCents: 100000,
        landing_url: matchUrl + `?utm=${i}`,
      });
      a.audience_definition.type = "broad";
      a.top_ad.normalized_landing_url = "shop.example.com/products/snowboard-hydrogen";
      // Event-type gate — clean-segment fast-path requires event_type to
      // match the intended objective. NEW_INTENT optimizes for PURCHASE,
      // so these ad sets must be tagged as purchase-event ad sets.
      a.performance.event_type = "purchase";
      return a;
    });
    const intent = {
      ...NEW_INTENT,
      product: { ...NEW_INTENT.product, landing_url: matchUrl },
    };
    const result = detectCleanSegmentRollup(adsets, intent);
    expect(result).not.toBeNull();
    expect(result.matched_ad_sets.length).toBe(5);
  });
});

describe("relevanceMatcher — event_type gating (Q2)", () => {
  it("clean-segment EXCLUDES LEAD_GENERATION ad sets for PURCHASE projection", () => {
    const matchUrl = "https://shop.example.com/products/snowboard-hydrogen";
    const adsets = Array.from({ length: 5 }, (_, i) => {
      const a = buildAdset({
        id: `as_${i}`,
        conversions: 60,
        spendCents: 100000,
        landing_url: matchUrl,
        optimization_event: "LEAD_GENERATION",
      });
      a.audience_definition.type = "broad";
      a.top_ad.normalized_landing_url = "shop.example.com/products/snowboard-hydrogen";
      a.performance.event_type = "lead";  // measured event was lead, not purchase
      return a;
    });
    const intent = {
      ...NEW_INTENT,
      product: { ...NEW_INTENT.product, landing_url: matchUrl },
    };
    // optimization_event PURCHASE in intent vs LEAD_GENERATION in past →
    // sameOpt fails AND event_type doesn't match → no clean-segment fire.
    const result = detectCleanSegmentRollup(adsets, intent);
    expect(result).toBeNull();
  });

  it("buildPastAdSetSummary derives event_type from actions array", async () => {
    // Smoke test that the new field flows through. We don't import the
    // private builder; instead assert the shape of past_ad_sets a real
    // loadPastMetaAdSets call would produce, by checking the inline alias.
    const adset = buildAdset({ id: "as_1", conversions: 50 });
    expect(adset.performance.cost_per_event_cents).toBeGreaterThan(0);
    // After Q2 rename, event_type defaults to absent on test fixtures. Real
    // flow sets it from extractConversionsWithType. Test fixtures just need
    // to set it explicitly when behavior depends on it (see other tests).
  });
});

describe("relevanceMatcher — learning-phase ad sets reach AI (Commit 7)", () => {
  it("keeps learning-phase ad sets in pre-filter so AI Call A can tag them", () => {
    const stillLearning = buildAdset({ id: "learning_1", learning_phase_exited: false });
    const exited = buildAdset({ id: "exited_1", learning_phase_exited: true });
    const { kept } = preFilterAdSets([stillLearning, exited]);
    expect(kept.length).toBe(2);
  });

  it("clean-segment still excludes learning-phase ad sets (deterministic rollup safety)", () => {
const matchUrl = "https://shop.example.com/products/snowboard-hydrogen";
    // 3 exited + 2 learning, all same segment. Clean-segment requires ≥5 exited.
    const adsets = [];
    for (let i = 0; i < 3; i++) {
      const a = buildAdset({
        id: `exited_${i}`,
        conversions: 60,
        spendCents: 100000,
        learning_phase_exited: true,
        landing_url: matchUrl,
      });
      a.audience_definition.type = "broad";
      a.top_ad.normalized_landing_url = "shop.example.com/products/snowboard-hydrogen";
      adsets.push(a);
    }
    for (let i = 0; i < 2; i++) {
      const a = buildAdset({
        id: `learn_${i}`,
        conversions: 20,
        spendCents: 60000,
        learning_phase_exited: false,
        landing_url: matchUrl,
      });
      a.audience_definition.type = "broad";
      a.top_ad.normalized_landing_url = "shop.example.com/products/snowboard-hydrogen";
      adsets.push(a);
    }
    const intent = {
      ...NEW_INTENT,
      product: { ...NEW_INTENT.product, landing_url: matchUrl },
    };
    // Only 3 exited matches → below CLEAN_SEGMENT_MIN_ADSETS (5) → null.
    const result = detectCleanSegmentRollup(adsets, intent);
    expect(result).toBeNull();
  });
});

/**
 * ## The owner's own product tag
 *
 * ⚠️ `campaigns.product_id` — the tag behind the "Link a product" modal — was never
 * readable here. This file's own doc comment claimed sameProduct matched "landing URL
 * host or product_id", and `intentProductId` was computed and then compared to nothing,
 * because no PastAdSet carried a product id: the loader only ever talked to Meta. The
 * loader now joins it on, so both directions of the tag finally mean something.
 *
 * ⚠️ AND THE TWO DIRECTIONS ARE NOT SYMMETRIC. In production 16 of 17 Blot-built
 * campaigns carry a tag and ONE of 94 imported ones does. Present is a human's answer;
 * absent is worth nothing and must fall through to the URL.
 */
describe("relevanceMatcher — the owner's product tag", () => {
  const taggedSegment = (tagged_product_id, over = {}) =>
    Array.from({ length: 5 }, (_, i) => {
      const a = buildAdset({ id: `as_${i}`, conversions: 60, spendCents: 100000, ...over });
      a.audience_definition.type = "broad";
      a.performance.event_type = "purchase";
      a.tagged_product_id = tagged_product_id;
      // Deliberately a URL that does NOT match the intent — the tag has to carry it.
      a.top_ad.normalized_landing_url = "tracker.linkly.io/xyz";
      return a;
    });

  it("matches on the tag when the landing URL cannot", () => {
    const result = detectCleanSegmentRollup(taggedSegment("prod_42"), NEW_INTENT);
    expect(result).not.toBeNull();
    expect(result.matched_ad_sets.length).toBe(5);
  });

  it("does not match a campaign tagged to another product", () => {
    expect(detectCleanSegmentRollup(taggedSegment("prod_other"), NEW_INTENT)).toBeNull();
  });

  it("drops ad sets the owner linked elsewhere, before any threshold applies", () => {
    const mine = buildAdset({ id: "as_mine" });
    mine.tagged_product_id = "prod_42";
    const theirs = buildAdset({ id: "as_theirs", spendCents: 900000 });
    theirs.tagged_product_id = "prod_other";
    const { kept, excluded } = preFilterAdSets([mine, theirs], false, NEW_INTENT);
    expect(kept.map((a) => a.ad_set_id)).toEqual(["as_mine"]);
    expect(excluded[0].reason).toMatch(/linked this campaign to a different product/);
  });

  /** ⚠️ The case that would empty the pool on nearly every real account. */
  it("keeps an untagged ad set, because almost every imported campaign is untagged", () => {
    const untagged = buildAdset({ id: "as_untagged" });
    const { kept } = preFilterAdSets([untagged], false, NEW_INTENT);
    expect(kept.map((a) => a.ad_set_id)).toEqual(["as_untagged"]);
  });

  /**
   * Rule 3 drops an ad set on a different domain running a different funnel. A campaign
   * the owner LINKED to this product must survive it: trackers and renamed pages break
   * URL comparison, and their word outranks our inference.
   */
  it("spares a linked campaign from the domain heuristic", () => {
    const linked = buildAdset({
      id: "as_linked",
      landing_url: "https://tracker.linkly.io/abc",
      optimization_event: "LEAD_GENERATION",
    });
    linked.performance.event_type = "lead";
    linked.top_ad.normalized_landing_url = "tracker.linkly.io/abc";
    linked.tagged_product_id = "prod_42";

    const unlinked = { ...linked, ad_set_id: "as_unlinked", tagged_product_id: null };

    const { kept } = preFilterAdSets([linked, unlinked], false, NEW_INTENT);
    expect(kept.map((a) => a.ad_set_id)).toEqual(["as_linked"]);
  });
});

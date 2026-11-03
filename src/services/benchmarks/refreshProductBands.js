/**
 * refreshProductBands — Path C: resolve and cache bands at the product level.
 *
 * Orchestrates the 3-tier band cascade for a single product and writes the
 * resolved bands to `products.expected_bands`. Called by:
 *   1. Lazy fallback at plan time (JIT) — the strategist calls this with
 *      force=false right before composing a plan (sharedHelpers.js). This is the
 *      primary path: first plan for a product pays the cost, later plans hit the
 *      90-day TTL cache and skip the work in a few ms.
 *   2. Refresh API endpoint (manual "Refresh benchmarks" button, force=true)
 *
 * There is NO background cron for this — refresh is entirely JIT + cached. (The
 * aggregate-benchmarks cron builds the platform-wide corpus, not product bands.)
 *
 * Stores only BASE bands (12-13 metrics depending on creative mix). Per-plan
 * synthetics (impression count, margin_adjusted_roas) are computed at plan
 * composition time via addSyntheticPlanLevelBands.
 *
 * Refresh skip logic:
 *   - !force AND bands_computed_at exists AND <TTL_DAYS old AND dimensions match
 *
 * Dimension drift: if industry, product_type, AOV bracket, or objective
 * changed since last refresh, the cached bands are stale even within TTL.
 * The dimensions check covers this.
 */

import { customerValueFor } from "@/lib/ads/business/resolveRevenuePerOrder";
import { resolveExpectedBands } from "@/lib/ads/business/resolveExpectedBands";
import {
  FUNNEL_TAXONOMY_ID,
  SAAS_FUNNEL_TAXONOMY_ID,
  resolveFunnelTaxonomyId,
} from "@/lib/ads/plan/v5/funnelTaxonomy.constants";
import { meterForLLM } from "@/lib/billing/credits";
import { runWithUsageMeter } from "@/lib/billing/usageContext";

// Source: master §6 TTL convention + benchmark_research_cache TTL | confidence: HIGH
const TTL_DAYS = 90;

// Source: existing aov-bracket convention in funnelBenchmarkPlaybook.js | confidence: HIGH
const AOV_BRACKET_LOW_THRESHOLD_CENTS = 3000;   // <$30
const AOV_BRACKET_HIGH_THRESHOLD_CENTS = 10000; // >$100

const DEFAULT_CREATIVE_MIX = "mixed";

/**
 * Bands are cached per product BEFORE any plan exists, so there's no chosen
 * objective yet. We research against the objective the product's funnel will
 * almost certainly use, then the plan re-resolves if the strategist picks
 * differently (dimension drift invalidates the cache).
 */
function objectiveForFunnel(funnelTaxonomyId) {
  return funnelTaxonomyId === SAAS_FUNNEL_TAXONOMY_ID ? "OUTCOME_LEADS" : "OUTCOME_SALES";
}

/**
 * @param {Object} args
 * @param {Object} args.supabase — service-role client (or admin client)
 * @param {string} args.productId
 * @param {boolean} [args.force=false] — bypass TTL + dimension-drift skip
 * @returns {Promise<{ refreshed: boolean, reason: string, bandsCount?: number, dimensions?: Object }>}
 */
const inFlight = new Map();

/**
 * One refresh per product at a time in this process: a caller that arrives while one is running
 * gets that one's result. A forced refresh always runs its own.
 *
 * ⚠️ THIS IS WHAT LETS THE BUILD TURN START IT EARLY. A cold refresh is 10-30s inside the plan
 * emit, after Opus has already spent a minute writing the strategy. runBlot starts it when the
 * build turn opens (it reads only the product row, never the strategy), and the emit's own call
 * joins it here instead of starting again.
 *
 * ⚠️ THE EARLY START PASSES `bust: false`, AND MUST. The cache bust rewrites every conversation's
 * whole metadata from a read taken moments before, so firing it while propose_strategy saves its
 * record could wipe the strategy the build is about to read. The caller that wants the bust (the
 * emit) gets it at the moment it always did: after a run it joined, the fresh check runs again
 * (two reads, no model) and busts on its skip path.
 */
export function refreshProductBands(args = {}) {
  if (args.force || !args.productId) return refreshProductBandsNow(args);
  const wantsBust = args.bust !== false;
  const running = inFlight.get(args.productId);
  if (running) return running.busts || !wantsBust ? running.run : running.run.then(() => refreshProductBandsNow(args));
  const run = refreshProductBandsNow(args).finally(() => inFlight.delete(args.productId));
  inFlight.set(args.productId, { run, busts: wantsBust });
  return run;
}

async function refreshProductBandsNow({ supabase, productId, force = false, bust = true } = {}) {
  if (!supabase || !productId) {
    return { refreshed: false, reason: "missing_args" };
  }

  // 1. Fetch product
  const { data: product, error: productErr } = await supabase
    .from("products")
    .select("id, user_id, product_type, price_cents, aov_cents, customer_value_cents, margin_percent, expected_bands, bands_computed_at, bands_dimensions")
    .eq("id", productId)
    .maybeSingle();

  if (productErr || !product) {
    return { refreshed: false, reason: "product_not_found" };
  }

  // 2. Fetch industry from business_profiles
  const { data: businessProfile } = await supabase
    .from("business_profiles")
    .select("industry")
    .eq("user_id", product.user_id)
    .maybeSingle();

  const industry = businessProfile?.industry || null;
  const funnelTaxonomyId = resolveFunnelTaxonomyId({ productType: product.product_type || null });

  // 3. Derive canonical dimensions
  const dimensions = {
    industry,
    productType: product.product_type || null,
    aovBracket: aovBracketFromCents(product.aov_cents ?? product.price_cents),
    // A subscription or service product runs a signup funnel, so its bands
    // must be researched against Leads and the signup catalog. Defaulting
    // every product to Sales asked the researcher for a purchase rate on a
    // product that never has a checkout.
    objective: objectiveForFunnel(funnelTaxonomyId),
    creativeMix: DEFAULT_CREATIVE_MIX,
    funnelTaxonomyId,
  };

  // 4. Skip if recent + dimensions unchanged + not forced
  if (!force && isFresh(product.bands_computed_at, product.bands_dimensions, dimensions)) {
    const bandsCount = Array.isArray(product.expected_bands) ? product.expected_bands.length : 0;
    console.info(`[Path C] refreshProductBands product=${productId} skip=fresh bandsCount=${bandsCount} dims=${JSON.stringify(dimensions)}`);
    // Bust strategist cache even on skip — covers the case where strategist
    // cache was populated BEFORE bands were ever written for this product
    // (or before the loader fetched the new columns). Eliminates the
    // perpetual re-sync fallback in sharedHelpers.
    if (bust && bandsCount > 0) {
      bustStrategistProductCache(supabase, product.user_id, product.id)
        .catch((err) => console.warn("[refreshProductBands] cache bust (skip path) failed:", err.message));
    }
    return { refreshed: false, reason: "fresh", bandsCount, dimensions };
  }

  // 5. Resolve via cascade
  const economics = {
    aovCents: product.aov_cents ?? product.price_cents ?? null,
    marginPercent: product.margin_percent ?? null,
  };

  // What a customer is worth: the product's own value first, then the account lifetime value
  // (customerValueFor, 2026-11-03). Only the signup funnel reads it, so ecom products skip it.
  if (funnelTaxonomyId === SAAS_FUNNEL_TAXONOMY_ID) {
    const { data: econRow } = product.customer_value_cents > 0 ? { data: null } : await supabase
      .from("business_economics")
      .select("ltv_cents")
      .eq("user_id", product.user_id)
      .maybeSingle();
    economics.ltvCents = customerValueFor(product, econRow?.ltv_cents ?? null);
  }
  console.info(`[Path C] refreshProductBands product=${productId} → running cascade (force=${force}, dims=${JSON.stringify(dimensions)})`);
  const startMs = Date.now();
  // The cascade's top tier is researchBenchmarkBands — a premium-model call with
  // live web search, one of our most expensive LLM ops. Meter it to the product
  // owner here so EVERY caller (setup fill, manual button, background cron, lazy
  // plan-time fallback) bills the user, not the house. The router debits via this
  // ALS scope. product.user_id is always present (selected above).
  const bands = await runWithUsageMeter(
    meterForLLM({ userId: product.user_id, supabase }, "benchmarks"),
    () =>
      resolveExpectedBands({
        supabase,
        userId: product.user_id,
        productId: product.id,
        dimensions,
        economics,
        // Cohort data for AOV variance fetched separately when available;
        // null fallback uses default ±15% spread.
        cohort: null,
      }),
  );
  const elapsedMs = Date.now() - startMs;
  const tierCounts = (bands || []).reduce((acc, b) => {
    const t = b?.source?.tier || "unknown";
    acc[t] = (acc[t] || 0) + 1;
    return acc;
  }, {});
  console.info(`[Path C] refreshProductBands cascade complete product=${productId} bands=${(bands || []).length} elapsedMs=${elapsedMs} tiers=${JSON.stringify(tierCounts)}`);

  if (!bands || bands.length === 0) {
    return { refreshed: false, reason: "cascade_returned_empty", dimensions };
  }

  // 6. Write back to product
  const { error: updateErr } = await supabase
    .from("products")
    .update({
      expected_bands: bands,
      bands_computed_at: new Date().toISOString(),
      bands_dimensions: dimensions,
    })
    .eq("id", productId);

  if (updateErr) {
    console.warn("[refreshProductBands] write failed:", updateErr.message);
    return { refreshed: false, reason: "write_failed", dimensions };
  }

  // Bust strategist product cache so subsequent context loads see fresh bands
  // instead of a stale snapshot. Matches the pattern used by
  // /api/shopify/products and /api/strategist/recommendations/refresh.
  // Fire-and-forget — failure here just leaves cache to expire at natural TTL,
  // and the lazy refetch in fusedEmitPlanDocument handles the gap.
  if (bust) {
    bustStrategistProductCache(supabase, product.user_id, product.id)
      .catch((err) => console.warn("[refreshProductBands] cache bust failed:", err.message));
  }

  return {
    refreshed: true,
    reason: force ? "forced" : (product.bands_computed_at ? "ttl_expired_or_drift" : "initial"),
    bandsCount: bands.length,
    dimensions,
  };
}

/**
 * Drop products + cohort + products_one_v2_<id> sections from strategist_cache
 * on every conversation the user owns. After bands are written, the next
 * strategist context load will fetch a fresh product row including the new
 * expected_bands instead of a stale snapshot.
 */
async function bustStrategistProductCache(supabase, userId, productId) {
  if (!supabase || !userId) return;
  const { data: convs } = await supabase
    .from("conversations")
    .select("id, metadata")
    .eq("user_id", userId)
    .not("metadata->strategist_cache", "is", null);
  if (!convs?.length) return;

  const keysToBust = ["products", "cohort"];
  if (productId) keysToBust.push(`products_one_v2_${productId}`);

  let bustedCount = 0;
  for (const c of convs) {
    const cache = { ...((c.metadata && c.metadata.strategist_cache) || {}) };
    let dirty = false;
    for (const key of keysToBust) {
      if (key in cache) { delete cache[key]; dirty = true; }
    }
    if (!dirty) continue;
    await supabase
      .from("conversations")
      .update({ metadata: { ...c.metadata, strategist_cache: cache } })
      .eq("id", c.id)
      .eq("user_id", userId);
    bustedCount += 1;
  }
  if (bustedCount > 0) {
    console.info(`[Path C] refreshProductBands busted strategist_cache sections in ${bustedCount} conversations (keys: ${keysToBust.join(",")})`);
  }
}

function aovBracketFromCents(aovCents) {
  if (!Number.isFinite(aovCents) || aovCents <= 0) return "MID";
  if (aovCents < AOV_BRACKET_LOW_THRESHOLD_CENTS) return "LOW";
  if (aovCents > AOV_BRACKET_HIGH_THRESHOLD_CENTS) return "HIGH";
  return "MID";
}

function isFresh(computedAt, storedDimensions, currentDimensions) {
  if (!computedAt) return false;
  const ageMs = Date.now() - Date.parse(computedAt);
  if (!Number.isFinite(ageMs) || ageMs > TTL_DAYS * 24 * 60 * 60 * 1000) return false;
  if (!storedDimensions) return false;
  // All canonical dimension keys must match.
  const keys = ["industry", "productType", "aovBracket", "objective", "creativeMix", "funnelTaxonomyId"];
  for (const k of keys) {
    // Rows written before funnelTaxonomyId existed have no stored value. They
    // were all resolved under the ecom catalog, so read the absent key as that
    // rather than as a mismatch — otherwise adding this dimension marks every
    // product in the database stale at once and re-runs the premium research
    // call for all of them.
    const stored = k === "funnelTaxonomyId"
      ? (storedDimensions[k] ?? FUNNEL_TAXONOMY_ID)
      : storedDimensions[k];
    if (stored !== currentDimensions[k]) return false;
  }
  return true;
}

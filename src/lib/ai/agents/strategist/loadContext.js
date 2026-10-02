/**
 * loadStrategistContext — assembles `context_snapshot` for Path C.
 *
 * Output shape:
 *   {
 *     context_snapshot: {
 *       business: {                   // identity + economics + catalog + brand
 *         name, industry, business_model, source_url,
 *         address: { line1, line2, city, region, postal_code, country, lat, lng, place_id },
 *         aov_cents, margin_pct,      // headline (resolver cascade entry point)
 *         economics: { ...full breakdown... },
 *         products: [...],            // top-N
 *         cohort: {...} | null,
 *         has_cohort: bool,
 *         brand_kit: {                // creative-time concerns, voice, colors
 *           logo_url, description, target_audience,
 *           voice, value_props, words_to_avoid,
 *           brand_colors, typography, visual_style_tags,
 *           learning_signals,
 *         },
 *       },
 *       meta, benchmarks, page_context, setup_state, snapshot_at,
 *     },
 *     working_draft, discovery_intent, _cache_status,
 *   }
 *
 * Restructure replaces the prior `brand_kit` (mixed identity + brand assets)
 * + standalone `shopify` slot. Single `business` slot is the user's mental
 * model: "this business, with these economics, this catalog, this brand
 * voice." Resolvers + gap classifier + system prompt rendering all updated.
 *
 * Section-level cache (contextCache.js) handles TTL refresh per section.
 * Each loader fails soft → null. The runner reads working_draft + computes
 * gaps via gapClassifier.
 */

import { TTL, loadSection, persistCacheUpdates } from "./contextCache";
import { loadBusiness, loadBusinessLocation, loadEconomics, loadConnections, loadCounts } from "./loaders/tier1Loaders";
import {
  loadProducts, loadMetaAccount, loadCalibrated, loadPastLearnings, loadBenchmarks, loadPastMetaAdSets,
} from "./loaders/tier2Loaders";
import { loadAudiences } from "./loaders/audiencesLoader";
import { loadCohortMetrics } from "./loaders/cohortLoader";
import { loadDiscoveryIntent } from "./loaders/discoveryIntentLoader";
import { loadPageContext } from "./loaders/pageContextLoader";
import { rowsForUser } from "@/lib/ads/pixel/pixelIntegrationRows";
import { accountRowFor } from "@/lib/ads/meta/defaultAdAccount";

/**
 * Read the user's stated daily-equivalent from working_draft. Returns null
 * if budget hasn't been stated yet. Lifetime budgets without a duration
 * can't be normalized to daily, so they return null too — better to use
 * a budget-agnostic benchmark than a wrong assumption.
 */
function pickStatedDailyCents(conversation) {
  const bi = conversation?.metadata?.working_draft?.user_inputs?.budget_intent;
  if (!bi || !Number.isFinite(bi.amount_cents) || bi.amount_cents <= 0) return null;
  if (bi.period === "daily") return bi.amount_cents;
  if (bi.period === "lifetime" && Number.isFinite(bi.duration_days) && bi.duration_days > 0) {
    return Math.round(bi.amount_cents / bi.duration_days);
  }
  if (bi.period === "weekly") return Math.round(bi.amount_cents / 7);
  if (bi.period === "monthly") return Math.round(bi.amount_cents / 30);
  return null;
}

/**
 * The logo's signed URL, from the assets row flagged is_logo. Single small query — the same
 * cache section other places use, so it's deduped at the SWR level when the front end has
 * already loaded assets. Null on any failure (fail closed).
 */
async function loadLogoUrl(supabase, userId) {
  try {
    const { data: logoRow } = await supabase
      .from("assets")
      .select("storage_path")
      .eq("user_id", userId).eq("is_logo", true)
      .order("created_at", { ascending: false })
      .limit(1).maybeSingle();
    if (!logoRow?.storage_path) return null;
    const { data: signed } = await supabase.storage.from("assets")
      .createSignedUrl(logoRow.storage_path, 31536000);
    return signed?.signedUrl || null;
  } catch (_) {
    return null;
  }
}

/**
 * Segment past ad sets by event_type ("purchase" | "lead" | "subscribe" | etc.)
 * and aggregate per-segment performance. Surfaced on context_snapshot.meta so
 * downstream consumers (decision_context, projection cascade) never accidentally
 * project lead-event CPA as if it were purchase-event CPA.
 *
 * Returns null when no past ad sets exist. Empty segments are omitted.
 */
function buildPastPerformanceSummary(pastAdSets) {
  if (!Array.isArray(pastAdSets) || pastAdSets.length === 0) return null;

  const byEventType = new Map();
  for (const adset of pastAdSets) {
    const evt = adset?.performance?.event_type || "unknown";
    if (!byEventType.has(evt)) byEventType.set(evt, []);
    byEventType.get(evt).push(adset);
  }

  const summary = {};
  for (const [eventType, adsets] of byEventType.entries()) {
    let totalSpend = 0, totalConversions = 0, weightedCpaSum = 0, weightSum = 0;
    const cpas = [];
    for (const a of adsets) {
      const spend = a?.performance?.spend_cents || 0;
      const conversions = a?.performance?.conversions || 0;
      const cpa = a?.performance?.cost_per_event_cents;
      totalSpend += spend;
      totalConversions += conversions;
      if (cpa != null && cpa > 0) {
        cpas.push(cpa);
        weightedCpaSum += cpa * spend;
        weightSum += spend;
      }
    }
    cpas.sort((a, b) => a - b);
    const p25 = cpas.length > 0 ? cpas[Math.floor(cpas.length * 0.25)] : null;
    const p75 = cpas.length > 0 ? cpas[Math.floor(cpas.length * 0.75)] : null;
    summary[`${eventType}_event_history`] = {
      ad_set_count: adsets.length,
      total_spend_cents: totalSpend,
      total_conversions: totalConversions,
      weighted_avg_cost_per_event_cents: weightSum > 0 ? Math.round(weightedCpaSum / weightSum) : null,
      p25_cost_per_event_cents: p25,
      p75_cost_per_event_cents: p75,
    };
  }
  return summary;
}

export async function loadStrategistContext({
  supabase, userId, conversationId, conversation,
  brandKit = null, businessProfile = null,
  mode = "converse",
  objective = "SALES",
  pageContext = null,
  // When set, loadProducts fetches only this one row instead of the full
  // catalog. Caller derives the hint from working_draft.user_inputs
  // .product_id_choice (prior-turn pick) OR mentions.products[0] (this
  // turn's @-mention). Saves the 30-row Supabase query + N asset signed-
  // URL generations when the chosen product is unambiguous.
  chosenProductIdHint = null,
}) {
  const cache = conversation?.metadata?.strategist_cache || {};
  const updates = {};

  // ── Always-on sections ────────────────────────────────────────────────
  const businessIdentity = loadBusiness({ brandKit, businessProfile });
  const heavy = mode === "plan" || mode === "analyze";
  // The logo and the ad-account rows read nothing above, so they ride in the same batch rather
  // than adding two more round trips after it.
  const [economicsResult, connectionsResult, countsResult, locationData, logoUrl, metaRowsResult] = await Promise.all([
    loadSection({
      cache, updates, section: "economics", ttlMs: TTL.economics,
      loader: () => loadEconomics({ supabase, userId, brandKit }),
    }),
    loadSection({
      cache, updates, section: "connections", ttlMs: TTL.connections,
      loader: () => loadConnections({ supabase, userId, brandKit }),
    }),
    loadSection({
      cache, updates, section: "counts", ttlMs: TTL.counts,
      loader: () => loadCounts({ supabase, userId }),
    }),
    loadSection({
      cache, updates, section: "business_location", ttlMs: TTL.business_location,
      loader: () => loadBusinessLocation({ supabase, userId }),
    }),
    loadLogoUrl(supabase, userId),
    heavy ? rowsForUser(supabase, userId, "ad_account_id, metadata") : null,
  ]);

  const setup_state = {
    has_brand_kit: !!businessIdentity.name,
    has_shopify: connectionsResult.data?.has_shopify ?? false,
    has_meta: connectionsResult.data?.has_meta ?? false,
    has_pixel: connectionsResult.data?.has_pixel ?? false,
    has_business_economics: connectionsResult.data?.has_business_economics ?? false,
    product_count: 0,
    asset_count: countsResult.data?.asset_count ?? 0,
  };

  // ── Heavier sections (mode === plan|analyze) ──────────────────────────
  let products = [];
  let cohort = null;
  let meta = null;
  let benchmarks = null;

  if (heavy) {
    /**
     * ⚠️ THE ACCOUNT IS PART OF THE CACHE KEY. These sections live on the conversation
     * for hours, so a plain "meta_account" key kept serving the old account after the
     * owner changed their default or picked another account in this chat. Resolving
     * the account first is one cheap read; a different account is simply a miss.
     */
    const selectedAdAccountId = conversation?.metadata?.selected_ad_account_id || null;
    const metaRows = metaRowsResult?.data;
    const metaAccountId = accountRowFor(metaRows, selectedAdAccountId)?.ad_account_id || null;
    const byAccount = (section) => (metaAccountId ? `${section}:${metaAccountId}` : section);

    const [productsRes, metaAccount, calibrated, pastLearnings, benchmarksData, audiences, cohortRes, pastAdSets] = await Promise.all([
      loadSection({
        // v3 cache key — hint mode now returns the chosen product ONLY (no
        // pre-loaded alternatives). Bumping the section name busts stale
        // chosen+alternatives entries cached under v2.
        cache, updates, section: chosenProductIdHint ? `products_one_v3_${chosenProductIdHint}` : "products",
        ttlMs: TTL.products,
        loader: () => loadProducts({ supabase, userId, chosenProductIdHint }),
      }),
      loadSection({
        cache, updates, section: byAccount("meta_account"), ttlMs: TTL.meta_account,
        loader: () => loadMetaAccount({ supabase, userId, adAccountId: metaAccountId }),
      }),
      loadSection({
        cache, updates, section: byAccount("calibrated"), ttlMs: TTL.calibrated,
        loader: () => loadCalibrated({ supabase, userId, objective, adAccountId: metaAccountId }),
      }),
      loadSection({
        cache, updates, section: "past_learnings", ttlMs: TTL.past_learnings,
        loader: () => loadPastLearnings({ supabase, userId }),
      }),
      loadSection({
        cache, updates, section: "benchmarks", ttlMs: TTL.benchmarks,
        loader: () => loadBenchmarks({
          supabase, brandKit, businessProfile,
          // INTENTIONALLY null — Path C strategist resolves AOV from the
          // chosen product (not account-wide business_economics), so passing
          // store-wide AOV here would bracket the playbook fallback against
          // the wrong bucket (e.g., $1588 store AOV bracketing as 200_plus
          // when the actual product is a $749 snowboard). resolveBenchmarks
          // skips the AOV bracket dimension when null instead of forcing
          // the smallest bracket. The fallback layer becomes less specific
          // but more honest. Layer 1 (calibrated past Meta), Layer 2 (AI
          // relevance match), and Layer 3 (AI funnel estimator) all pull
          // product AOV from `chosenProduct(workingDraft, ctx)` directly.
          aovCents: null,
          // Pass the user's stated daily so L3/L4 can match the right
          // budget bucket. When unstated (null), resolveBenchmarks now
          // skips the budget filter entirely instead of forcing the
          // smallest bracket — see resolveBenchmarks.js for rationale.
          dailyBudgetCents: pickStatedDailyCents(conversation),
          geo: conversation?.metadata?.working_draft?.user_inputs?.geo_intent || null,
          objective,
        }),
      }),
      loadSection({
        cache, updates, section: "audiences", ttlMs: TTL.audiences,
        loader: () => loadAudiences({ supabase, userId }),
      }),
      loadSection({
        cache, updates, section: "cohort", ttlMs: TTL.audiences,
        loader: () => loadCohortMetrics({ supabase, userId }),
      }),
      // Past Meta ad sets — slim per-adset summary fed to relevanceMatcher
      // (AI Call A). Cached at past_meta_ad_sets section, 6h TTL. Idle-gap
      // delta poll invalidates earlier if the user actually changed something.
      loadSection({
        cache, updates, section: "past_meta_ad_sets", ttlMs: TTL.past_meta_ad_sets,
        // Thread cache + updates through so URL resolutions (per-ad-set
        // landing URL normalization with redirect-following for trackers)
        // can read prior resolutions and write new ones to
        // metadata.strategist_cache.url_resolutions.
        /**
         * ⚠️ WHICH ACCOUNT'S HISTORY. An owner with several ad accounts is usually
         * running several businesses, so an unscoped read plans this campaign off
         * another business's results — numbers that are real, specific and about
         * somebody else. The conversation remembers the answer once the account card
         * has been answered; without it resolveAdAccount refuses to guess and this
         * loader returns null rather than reading an arbitrary account.
         */
        loader: () => loadPastMetaAdSets({
          supabase,
          userId,
          cache,
          cacheUpdates: updates,
          adAccountId: conversation?.metadata?.selected_ad_account_id || null,
        }),
      }),
    ]);

    products = productsRes.data || [];
    cohort = cohortRes.data || null;
    setup_state.product_count = products.length;

    // Audiences live in our own customer_lists table — independent of Meta
    // connection. A user can upload a CSV before connecting Meta. Always
    // surface audiences on the meta slot so setup card + gap classifier +
    // recommendations card all see the same data shape regardless of Meta
    // status. Meta-specific fields (pixel, ad_account_id, etc.) only fill
    // in when metaAccount.data is present.
    meta = {
      ad_account_id: null,
      pixel_id: null,
      pixels: [],
      pixel_event_volumes_28d: null,
      pixel_optimization_options: null,
      pixel_signup_optimization_options: null,
      product_catalog: { has_catalog: false, catalog_id: null, product_count: 0, source: null },
      audiences: audiences.data || [],
      calibrated_metrics: null,
      past_winning_angles: pastLearnings.data,
      past_ad_sets: [],
      past_performance_summary: null,
      as_of: new Date().toISOString(),
    };

    if (metaAccount.data) {
      // Join custom_audience_ids on each past ad set against the loaded
      // `audiences` list so AI Call A sees real audience names (not just
      // IDs). When an ID isn't in the audience list, leave the slot empty —
      // AI reasons from what's there, doesn't fabricate.
      const audienceNameById = new Map();
      for (const a of (audiences.data || [])) {
        if (a?.id) audienceNameById.set(String(a.id), a.name || null);
      }
      const enrichedAdSets = (pastAdSets.data || []).map((adset) => {
        const ids = adset.audience_definition?.custom_audience_ids || [];
        const names = ids.map((id) => audienceNameById.get(String(id))).filter(Boolean);
        return {
          ...adset,
          audience_definition: {
            ...adset.audience_definition,
            custom_audience_names: names,
          },
        };
      });

      meta = {
        ...meta,
        ad_account_id: metaAccount.data.ad_account_id,
        ad_account_name: metaAccount.data.ad_account_name || null,
        ad_account_currency: metaAccount.data.ad_account_currency || "USD",
        ad_account_timezone: metaAccount.data.ad_account_timezone || null,
        // Selected Facebook page — feeds the Instant Form lead path (page_id)
        // and every creative. Null until the user picks one at Meta connect.
        page_id: metaAccount.data.page_id || null,
        page_name: metaAccount.data.page_name || null,
        pixel_id: metaAccount.data.pixel_id,
        pixels: metaAccount.data.pixels || [],
        pixel_event_volumes_28d: metaAccount.data.pixel_event_volumes_28d,
        // Derived: which optimization event has enough volume to actually
        // optimize on. Strategist references this when picking optimization_event
        // so the LLM doesn't propose PURCHASE on a pixel with 0 events.
        pixel_optimization_options: metaAccount.data.pixel_optimization_options || null,
        pixel_signup_optimization_options: metaAccount.data.pixel_signup_optimization_options || null,
        // Catalog availability gates Advantage+ Shopping; strategist surfaces
        // catalog sync as an upgrade path when ASC would otherwise be optimal.
        product_catalog: metaAccount.data.product_catalog || { has_catalog: false, catalog_id: null, product_count: 0, source: null },
        calibrated_metrics: calibrated.data,
        past_ad_sets: enrichedAdSets,   // [] when no past data; [{...}] when present
        // Past performance segmented by event_type so projection consumers
        // never conflate cost-per-lead with cost-per-purchase. Computed once
        // here so downstream readers don't have to re-segment the array.
        past_performance_summary: buildPastPerformanceSummary(enrichedAdSets),
      };
    }

    benchmarks = benchmarksData.data || null;
  }

  // ── Compose the unified `business` slot ───────────────────────────────
  // Identity + non-economic context + catalog + brand assets, all under one
  // roof.
  //
  // Account-level AOV and margin are INTENTIONALLY NOT included here. Path C
  // is single-product by design: break-even math reads exclusively from the
  // chosen product (product.aov_cents → product.price_cents) plus per-plan
  // overrides. Account-level economics are a weighted catalog average that
  // doesn't reflect any single product's basket reality (a $10 gift card
  // buyer's basket isn't $1,000 even if the average customer's is).
  //
  // The `business_economics` DB table still holds these values for other
  // surfaces (Settings dashboards, future flows). They just don't enter the
  // strategist's mental model anymore — that's the right scope for this
  // agent. If the strategist's reasoning ever legitimately needs catalog-level
  // AOV (e.g. cross-product analysis), surface it via a dedicated tool call,
  // not via passive context.
  //
  // Non-economic signals from business_economics (LTV, repeat rate, monthly
  // revenue/orders) stay in the `economics` sub-slot below — they're
  // catalog-wide signals that DON'T conflict with product math.
  const economics = economicsResult.data || {};
  const location = locationData.data || {};
  const business = {
    name: businessIdentity.name,
    industry: businessIdentity.industry,
    business_model: businessIdentity.business_model,
    source_url: businessIdentity.source_url || location.source_url || null,
    address: location.address || null,
    traffic: location.traffic_overview ? {
      overview: location.traffic_overview,
      sources: location.traffic_sources || null,
      fetched_at: location.traffic_fetched_at || null,
    } : null,
    // Per-account campaign defaults (geo, pixel, future: audience, optimization
    // event). Read by runStrategist's first-turn seed to pre-populate
    // working_draft.user_inputs and skip the corresponding intake card when
    // behavior === "use_default".
    campaign_defaults: location.campaign_defaults || {},

    // Catalog-wide signals that don't conflict with single-product break-even
    // math. AOV/margin/break-even fields are excluded — those live on the
    // chosen product. Repeat rate / LTV / monthly revenue stay because they
    // describe customer behavior, not product economics.
    economics: {
      ltv_cents: economics.ltv_cents ?? null,
      repeat_rate_pct: economics.repeat_rate_pct ?? null,
      return_rate_pct: economics.return_rate_pct ?? null,
      monthly_revenue_cents: economics.monthly_revenue_cents ?? null,
      monthly_order_count: economics.monthly_order_count ?? null,
      revenue_currency: economics.revenue_currency || null,
      revenue_fetched_at: economics.revenue_fetched_at || null,
      as_of: economics.as_of || null,
    },

    // Catalog signal (folded in from the prior `shopify` section).
    products,
    cohort,
    has_cohort: !!cohort,

    // Brand assets — creative + voice. User's preferred grouping puts
    // description + target_audience here even though they're business-level.
    brand_kit: {
      logo_url: logoUrl,
      description: businessIdentity.description || location.business_description || null,
      target_audience: businessIdentity.target_audience || location.target_audience || null,
      voice: businessIdentity.voice || null,
      tone_descriptors: businessIdentity.tone_descriptors || [],
      value_props: businessIdentity.value_props || [],
      words_to_avoid: businessIdentity.words_to_avoid || [],
      brand_colors: businessIdentity.brand_colors || null,
      typography: businessIdentity.typography || null,
      visual_style_tags: businessIdentity.visual_style_tags || [],
      learning_signals: businessIdentity.learning_signals || null,
      // Extended feedstock for creative-phase prompts. Read by
      // buildCreativePhaseContext to populate voice anchors + gap detection.
      ad_guidance: businessIdentity.ad_guidance || null,
      brand_voice_examples: businessIdentity.brand_voice_examples || [],
      restricted_topics: businessIdentity.restricted_topics || null,
      positioning_notes: businessIdentity.positioning_notes || null,
      key_materials: businessIdentity.key_materials || null,
      scraped_pages: businessIdentity.scraped_pages || null,
    },
  };

  const page_context = loadPageContext({ pageContext });
  const discovery_intent = loadDiscoveryIntent({ conversation });
  const workingDraft = conversation?.metadata?.working_draft || null;

  // AWAITED on purpose. persistCacheUpdates does a read-modify-write on
  // conversation.metadata; if we let it run fire-and-forget here, the
  // write can land AFTER runStrategist's persistWorkingDraft seed write
  // and clobber working_draft back to null. Symptom: campaign_defaults
  // (geo / pixel) seed correctly on turn 1, look correct mid-turn, then
  // disappear by turn 2 because this write overwrote them with stale
  // metadata. ~10-30ms latency cost is worth the correctness — we already
  // pay it on every cache miss anyway.
  if (Object.keys(updates).length > 0) {
    await persistCacheUpdates(supabase, conversationId, userId, updates);
  }

  // ── Structured trace log ─────────────────────────────────────────────
  console.log("[strategist:context]");
  console.dir({
    mode,
    business: {
      name: business.name,
      industry: business.industry,
      model: business.business_model,
      // AOV/margin intentionally NOT logged here — they're per-product now,
      // see business.products[*] for per-product economics. Surfacing
      // account-level AOV/margin in this trace was misleading + matched
      // exactly what we removed from the strategist's context for Path C.
      ltv: business.economics.ltv_cents,
      repeat_rate: business.economics.repeat_rate_pct,
      products: business.products.length,
      has_cohort: business.has_cohort,
      address_country: business.address?.country || null,
      brand: {
        has_logo: !!business.brand_kit.logo_url,
        has_voice: !!business.brand_kit.voice,
        has_audience: !!business.brand_kit.target_audience,
        words_to_avoid: business.brand_kit.words_to_avoid?.length || 0,
      },
    },
    setup: setup_state,
    meta: meta ? {
      ad_account: !!meta.ad_account_id,
      pixel: meta.pixel_id || null,
      pixels_count: meta.pixels?.length || 0,
      audiences: meta.audiences?.length || 0,
      meta_campaigns_total: meta.calibrated_metrics?.campaigns_total ?? 0,
      calibrated_sample_size: meta.calibrated_metrics?.sample_size ?? 0,
      calibrated_confidence: meta.calibrated_metrics?.confidence || null,
      past_learnings: meta.past_winning_angles?.length || 0,
    } : null,
    benchmarks_layer: benchmarks?.layer || null,
    page_context,
    discovery_intent: !!discovery_intent,
    working_draft_exists: !!workingDraft,
    cache_fresh: Object.keys(updates),
  }, { depth: null, colors: true });

  return {
    context_snapshot: {
      business,
      meta,
      benchmarks,
      page_context,
      setup_state,
      snapshot_at: new Date().toISOString(),
    },
    working_draft: workingDraft,
    discovery_intent,
    _cache_status: { fresh: Object.keys(updates) },
  };
}

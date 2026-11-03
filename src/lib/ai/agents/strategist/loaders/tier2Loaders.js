/**
 * Tier 2 loaders — loaded into strategist context when mode is `plan` or
 * `analyze`. Richer per-domain signal the agent uses to draft a real
 * recommendation: products, Meta state, calibrated past metrics, learnings,
 * audiences, industry benchmarks.
 *
 * Each loader fails soft: returns null on missing data, logs the reason.
 * The agent reads `data_quality.gaps` to decide whether to ask, request a
 * panel, or proceed with industry priors.
 */

import { rollupMetricsFromCampaigns, buildCalibratedMetricsPayload } from "@/lib/ads/business/rollupMetricsFromCampaigns";
import { resolveBenchmarks, deriveGeoRegion } from "@/lib/ads/business/resolveBenchmarks";
import { READABLE_ASSESSMENTS } from "@/lib/ads/business/learningAssessments";
import { resolveLandingUrl } from "@/lib/ads/business/normalizeUrl";
import { getCampaigns } from "@/services/meta";
import { getPixelsForAdAccount } from "@/services/meta/pixel";
import { getProductCatalogsForAdAccount } from "@/services/meta/catalogs";
import { getAdSetsByAccount } from "@/services/meta/adsets/read";
import { fetchAdsetInsightsBatched } from "@/services/meta/adsets/insightsBatched";
import { fetchAdLandingsByAccount } from "@/services/meta/ads/landingUrls";
import { getPixelVolumes } from "@/services/meta/pixelVolumeCache";
import { standardEventVolumes, mappingState, eventsFromVolumes } from "@/lib/ads/pixel/pixelEventMap";
import { resolveAdAccount } from "@/lib/ads/meta/resolveAdAccount";
import { accountRowFor } from "@/lib/ads/meta/defaultAdAccount";
import { rowsForUser } from "@/lib/ads/pixel/pixelIntegrationRows";

/**
 * Top products by recency. Returns up to N entries with name, price, margin,
 * landing page URL. Mirrors Path A's product-picker query so column names
 * stay aligned with the schema (margin_percent, created_at — not margin_pct
 * / updated_at). Filters to selected_for_import=true so synced-but-not-
 * imported Shopify products don't pollute the catalog.
 *
 * Image URLs live on assets joined via product_id; we don't fetch them here
 * to keep the load cheap. The review card falls back to an icon when null.
 *
 * Reviews are not pulled here — review-source integration deferred.
 */
/**
 * Load products for the strategist context.
 *
 * Two modes, gated on `chosenProductIdHint`:
 *   - Hint provided: fetch ONLY that product row + sign its one asset. Used
 *     when product_id_choice is already known (via @-mention or prior turn)
 *     and we don't need alternatives. Returns a single-element array.
 *   - No hint: fetch top-30 products + sign each asset. The full-catalog
 *     view, used on the first turn before a product is picked OR when the
 *     LLM may need to suggest alternatives.
 *
 * The cache section name is suffixed with the hint so the two modes don't
 * stomp each other's cache entries (full catalog vs single product have
 * different shapes; mixing produces stale-data bugs).
 *
 * If the LLM later needs the full catalog (e.g., profitable=false, suggesting
 * a different product), it calls the `get_top_products` tool, which fetches
 * fresh without going through this cache.
 */
export async function loadProducts({ supabase, userId, limit = 30, chosenProductIdHint = null }) {
  try {
    const fields = "id, shopify_product_id, title, price_cents, aov_cents, customer_value_cents, close_rate_pct, aov_source, aov_last_computed_at, margin_percent, product_type, product_url, units_sold_30d, status, created_at, expected_bands, bands_computed_at, bands_dimensions";
    let data = null;
    if (chosenProductIdHint) {
      // Chosen-product mode: fetch ONLY the chosen product. A campaign is
      // scoped to one product, so the strategy phase only needs that product's
      // economics — pre-loading alternatives bloated context every turn for a
      // swap-suggestion that rarely fired. If the user explicitly asks to
      // compare or switch, the LLM pulls other SKUs on demand via the
      // get_top_products tool.
      const { data: chosenRows, error } = await supabase.from("products").select(fields)
        .eq("user_id", userId).eq("selected_for_import", true)
        .eq("id", chosenProductIdHint).limit(1);
      if (error) {
        console.warn("[strategist/loadProducts] chosen fetch error:", error.message);
        return null;
      }
      const chosen = chosenRows?.[0];
      if (!chosen) return null;
      data = [chosen];
    } else {
      const { data: rows, error } = await supabase.from("products").select(fields)
        .eq("user_id", userId).eq("selected_for_import", true)
        .order("created_at", { ascending: false }).limit(limit);
      if (error) {
        console.warn("[strategist/loadProducts] supabase error:", error.message);
        return null;
      }
      data = rows;
    }
    if (!data?.length) return null;

    // Fetch the lowest-sort_order asset per product (its default thumbnail).
    // Mirrors /api/shopify/products' joining pattern. Single query for all
    // products, then we group + pick first per product_id, then sign storage
    // URLs. Cheap one-year signed URLs match what the products panel uses.
    const productIds = data.map((p) => p.id);
    const imageByProductId = {};
    if (productIds.length > 0) {
      const { data: assets } = await supabase
        .from("assets")
        .select("product_id, storage_path, sort_order")
        .eq("user_id", userId)
        .in("product_id", productIds)
        .order("sort_order", { ascending: true });
      const seen = new Set();
      const firsts = (assets || []).filter((a) => {
        if (seen.has(a.product_id) || !a.storage_path) return false;
        seen.add(a.product_id);
        return true;
      });
      await Promise.all(firsts.map(async (a) => {
        try {
          const { data: signed } = await supabase.storage.from("assets").createSignedUrl(a.storage_path, 31536000);
          if (signed?.signedUrl) imageByProductId[a.product_id] = signed.signedUrl;
        } catch (_) { /* fail closed */ }
      }));
    }

    const mapped = data.map((p) => ({
      id: p.id,
      shopify_product_id: p.shopify_product_id,
      name: p.title,
      product_type: p.product_type,
      price_cents: p.price_cents,
      aov_cents: p.aov_cents ?? null,  // bundle-aware AOV; null falls back to price in resolvers
      // What one customer is worth (subscription lifetime value, service value per customer), 2026-11-03.
      customer_value_cents: p.customer_value_cents ?? null,
      close_rate_pct: p.close_rate_pct != null ? Number(p.close_rate_pct) : null,
      aov_source: p.aov_source ?? null,  // 'shopify_basket' | 'user_manual' | null
      aov_last_computed_at: p.aov_last_computed_at ?? null,
      margin_pct: p.margin_percent,
      image_url: imageByProductId[p.id] || null,
      landing_page_url: p.product_url,
      inventory_status: p.units_sold_30d > 0 ? "in_stock" : "unknown",
      status: p.status,
    }));
    console.log("[strategist:products]");
    console.dir({
      count: mapped.length,
      with_image: mapped.filter((p) => p.image_url).length,
      titles: mapped.map((p) => p.name),
    }, { depth: null, colors: true });
    return mapped;
  } catch (err) {
    console.warn("[strategist/loadProducts]", err.message);
    return null;
  }
}

/**
 * Meta account snapshot — ad account, pixel(s), custom audiences metadata.
 * Pulls from user_integrations + a Meta API call for the full pixel list so
 * the gap classifier can detect "multiple pixels" and surface a confirm card,
 * not just the "no pixel" case. Pixel list call fails soft → returns just
 * the default pixel from metadata so existing behavior holds.
 */
export async function loadMetaAccount({ supabase, userId, adAccountId = null }) {
  try {
    /**
     * ⚠️ THE ACCOUNT THIS CHAT IS WORKING IN, THEN THE DEFAULT. This took the first
     * row of an unordered query, so for an owner with two businesses the plan's pixel,
     * page and currency could come from the other business while research read this
     * one. Same rule as getMetaIntegration and the chat route (defaultAdAccount.js).
     */
    const { data: rows } = await rowsForUser(supabase, userId, "id, ad_account_id, metadata, access_token");
    const data = accountRowFor(rows, adAccountId);
    if (!data?.ad_account_id) return null;
    const md = data.metadata || {};

    // Fetch the full pixel list AND product catalogs in parallel. Both are
    // non-fatal — failure falls back to "single-pixel-from-metadata" + "no
    // catalog" respectively.
    let pixels = [];
    let catalogs = [];
    if (data.access_token) {
      const [pixelsResult, catalogsResult] = await Promise.allSettled([
        getPixelsForAdAccount(data.access_token, data.ad_account_id),
        getProductCatalogsForAdAccount(data.access_token, data.ad_account_id),
      ]);
      if (pixelsResult.status === "fulfilled") {
        pixels = pixelsResult.value || [];
      } else {
        console.warn("[strategist/loadMetaAccount] pixel list fetch failed:", pixelsResult.reason?.message);
      }
      if (catalogsResult.status === "fulfilled") {
        catalogs = catalogsResult.value || [];
      } else {
        console.warn("[strategist/loadMetaAccount] catalog list fetch failed:", catalogsResult.reason?.message);
      }
    }

    // Product catalog availability gates Advantage+ Shopping. Strategist reads
    // this to decide whether to recommend ASC or fall back to Manual + Adv+
    // Audience. We pick the first catalog as the default ASC binding; users
    // with multiple catalogs (rare for our profile) get the first match.
    const product_catalog = catalogs.length > 0
      ? {
          has_catalog: true,
          catalog_id: catalogs[0].id,
          product_count: catalogs[0].product_count,
          source: "ad_account_assigned",
        }
      : { has_catalog: false, catalog_id: null, product_count: 0, source: null };

    // Derive optimization event recommendation deterministically from pixel
    // event volumes. The strategist references this in decision_context so
    // the LLM isn't guessing which event to optimize on.
    // Both ladders, always. The pixel is account-level but the funnel is
    // product-level, and the strategist picks the objective AFTER reading
    // this — so handing it only the checkout ladder is what made a
    // signup-led business look like it had no pixel events at all. Give it
    // both and let it choose against real volume on either side.
    /**
     * ⚠️ THIS IS WHERE THE VOLUMES COME FROM NOW. `md.pixel_event_volumes_28d`
     * was read in four places and written in none, so every plan ever built
     * reasoned about a pixel it could not see. Read-through cache: fetch when
     * stale, reuse for six hours, fall back to whatever is cached on failure.
     * Never throws — a pixel read must not be able to fail a plan.
     */
    const resolvedPixelId = md.pixel_id || (pixels.length === 1 ? pixels[0].id : null);
    const rawVolumes = await getPixelVolumes({
      supabase,
      integrationId: data.id,
      accessToken: data.access_token,
      pixelId: resolvedPixelId,
      metadata: md,
    });

    /**
     * ⚠️ RAW COUNTS ARE NOT CONVERSIONS UNTIL THE OWNER SAYS SO. The cache holds
     * every event the pixel fires, and on a real pixel most of them are clicks:
     * "Lead | Try Free" fired 30 times and not one was a lead. Counting a name
     * into a conversion bucket is exactly how button clicks got reported as
     * signups, so volumes are resolved through the owner's own mapping and
     * anything unanswered counts toward nothing.
     */
    // standard flag recovered from the name — the cache stores counts only, and
    // without it Meta's own PageView looks like an unidentified custom event.
    const eventNames = rawVolumes ? eventsFromVolumes(rawVolumes) : null;
    const pixelMap = md.pixel_event_map || null;
    const conversionVolumes = eventNames
      ? standardEventVolumes(eventNames, pixelMap, resolvedPixelId)
      : null;
    const mappingResolution = eventNames
      ? mappingState(pixelMap, resolvedPixelId, eventNames)
      : "unknown";


    return {
      ad_account_id: data.ad_account_id,
      ad_account_name: md.ad_account_name || null,  // stored at connect time; used in setup card
      // The unit every Meta figure in this plan is in, and the timezone Meta
      // reports it against. Both were fetched into `md` and then dropped at the
      // compose step, so the strategist priced German plans in dollars.
      ad_account_currency: md.ad_account_currency || "USD",
      ad_account_timezone: md.ad_account_timezone || null,
      // Selected Facebook page (page-picker step of Meta connect). Required by
      // the Instant Form lead path (promoted_object.page_id) and every creative;
      // surfaced so the strategist builds a leads plan instead of declining when
      // there's no pixel. Null until the user picks a page.
      page_id: md.page_id || null,
      page_name: md.page_name || null,
      // Stored selection wins. With no selection and exactly ONE pixel on the
      // account there is no real choice to make — auto-resolve to it so the
      // plan pins it and the user never sees a one-option picker. Accounts
      // with 2+ pixels stay null here; the Review-page picker owns that call.
      pixel_id: resolvedPixelId,
      /**
       * ⚠️ THE STRATEGIST PROMPT READS purchase_28d / lead_28d OFF THESE OBJECTS
       * AND NOTHING EVER WROTE THEM. Both buildChoicePrompt and judgeChoice
       * render a "Pixel signal" line from these two fields; the only place they
       * were ever set was the eval fixtures, so the evals passed on numbers
       * production cannot produce while every real user got "no recent
       * conversions" regardless of what their pixel was doing.
       */
      pixels: pixels.map((p) => (p.id === resolvedPixelId && conversionVolumes
        ? {
            ...p,
            purchase_28d: conversionVolumes.PURCHASE ?? null,
            lead_28d: (conversionVolumes.LEAD ?? 0)
              + (conversionVolumes.COMPLETE_REGISTRATION ?? 0)
              + (conversionVolumes.SUBSCRIBE ?? 0) || null,
          }
        : p)),
      // Enum-keyed (PURCHASE, COMPLETE_REGISTRATION), matching what every
      // consumer optimises toward. The cache's own keys are canonical and the
      // readers used PascalCase, so a miss read as a zero.
      pixel_event_volumes_28d: conversionVolumes,
      // What the pixel fires FULL STOP, conversions or not — so Blot can tell
      // "nothing is happening on your site" from "plenty is happening and none
      // of it is a completed conversion". Those need opposite advice.
      pixel_all_events_28d: rawVolumes || null,
      pixel_mapping_state: mappingResolution,
      pixel_has_no_conversion_event: !!conversionVolumes && Object.keys(conversionVolumes).length === 0,
      capi_status: md.capi_status || null,
      catalog_id: md.catalog_id || null,  // legacy field (from OAuth-time metadata)
      product_catalog,                // fresh from API — preferred source going forward
      // access_token deliberately NOT returned to agent context — used only
      // by drill-down tools that authenticate against Meta.
      _has_access_token: !!data.access_token,
    };
  } catch (err) {
    console.warn("[strategist/loadMetaAccount]", err.message);
    return null;
  }
}

/**
 * Calibrated metrics — Bayesian blend of past Meta campaign performance with
 * industry priors. Reuses the existing rollup pipeline. Returns null when no
 * past campaigns or no Meta integration.
 */
export async function loadCalibrated({ supabase, userId, objective, adAccountId = null }) {
  try {
    // Not .maybeSingle(): that errors on a second account and reads as "no history".
    const { data: rows } = await rowsForUser(supabase, userId, "access_token, ad_account_id, metadata");
    const integration = accountRowFor(rows, adAccountId);
    if (!integration?.access_token) return null;

    const all = await getCampaigns(integration.access_token, integration.ad_account_id, {
      datePreset: "maximum",
    });
    const past = (all || []).filter((c) => (c?.insights?.spend || 0) > 0);
    if (past.length === 0) return null;

    const rollup = rollupMetricsFromCampaigns({ campaigns: past, currentObjective: objective });
    let payload = buildCalibratedMetricsPayload(rollup, "past_campaigns");
    if (payload) payload = { ...payload, meta_cvr_pct: null }; // CVR is product-specific
    return {
      ...(payload || {}),
      sample_size: rollup.matchedObjectiveCount || 0,
      campaigns_total: rollup.campaignCount || 0,
      confidence: rollup.matchedObjectiveCount >= 3 ? "high" : (rollup.matchedObjectiveCount >= 1 ? "med" : "low"),
    };
  } catch (err) {
    console.warn("[strategist/loadCalibrated]", err.message);
    return null;
  }
}

/**
 * Past product learnings — winning angles, losing angles, audience priorities
 * accumulated from completed campaigns for this user.
 *
 * Filtered to `complete` and `complete_early_stop` so half-baked rows don't
 * poison confidence math. Limited to most-recent 10. Drill-down tool
 * `get_past_winning_angles(product_id)` runs the full Bayesian blend.
 */
export async function loadPastLearnings({ supabase, userId, productId = null, limit = 10 }) {
  try {
    let q = supabase
      .from("product_learnings")
      .select("id, product_id, campaign_number, winning_angles, losing_angles, creative_insights, audience_insights, actual_metrics, projected_metrics, variance, blot_assessment, blot_next_recommendation, objective, optimization_event, daily_budget_cents, duration_days, created_at")
      .eq("user_id", userId)
      // Include provisional (still-running) learnings so the planner's read-back
      // narrative sees developing results. The deterministic CPA blend
      // (productLearningsLoader) filters these back out — provisional data informs
      // the LLM's judgment but never the budget math.
      .in("blot_assessment", READABLE_ASSESSMENTS)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (productId) q = q.eq("product_id", productId);
    const { data } = await q;
    if (!data?.length) return null;
    return data.map((row) => ({
      campaign_number: row.campaign_number,
      product_id: row.product_id,
      objective: row.objective,
      winning_angles: row.winning_angles || [],
      losing_angles: row.losing_angles || [],
      audience_insights: row.audience_insights || null,
      // Graded creative genome + config, for buildPriorKnowledge (the read-back).
      creative_insights: row.creative_insights || null,
      optimization_event: row.optimization_event || null,
      daily_budget_cents: row.daily_budget_cents ?? null,
      duration_days: row.duration_days ?? null,
      cpa_cents: row.actual_metrics?.cpa_cents ?? null,
      roas: row.actual_metrics?.roas ?? null,
      // Legacy aliases the CPA blender (aggregateProductLearnings) reads.
      actual_cpa_cents: row.actual_metrics?.cpa_cents ?? null,
      actual_roas: row.actual_metrics?.roas ?? null,
      assessment: row.blot_assessment,
      next_recommendation: row.blot_next_recommendation,
      created_at: row.created_at,
    }));
  } catch (err) {
    console.warn("[strategist/loadPastLearnings]", err.message);
    return null;
  }
}

/**
 * Past Meta ad sets — slim per-adset summary fed to the strategist's
 * relevanceMatcher (AI Call A). Combines three Meta API calls (adsets,
 * batched adset insights, ad landing URLs) into a single PastAdSet[] array.
 *
 * Cap: returns top 100 by lifetime spend. The relevanceMatcher pre-filter
 * trims further (top 20 by recency × spend), so over-fetching here is fine
 * but bounded.
 *
 * Returns null when:
 *   - No active Meta integration (no token / no ad_account_id)
 *   - All three Meta calls fail (network, auth)
 *   - Account has zero ad sets
 *
 * Failures soft-degrade — partial success returns whatever resolved.
 */
export async function loadPastMetaAdSets({
  supabase, userId, maxAgeDays = 365, cache, cacheUpdates, adAccountId: preferredAdAccountId = null,
} = {}) {
  try {
    /**
     * ⚠️ THIS USED TO BE `.maybeSingle()` AND IT KILLED THE WHOLE FEATURE SILENTLY.
     *
     * Meta integration is one row PER ad account. `.maybeSingle()` ERRORS on more than
     * one row, and this destructured only `{ data }`, so the error vanished and a
     * two-account owner read as "not connected". Live 2026-09-10 that was
     * garwing@blot.dev — two active rows, both with tokens, 45 imported campaigns — so
     * loadPastMetaAdSets returned null, relevanceMatcher never ran, and the past-campaign
     * matching that feeds the budget projection was dead for the one account with enough
     * history to use it. Nothing was logged.
     *
     * resolveAdAccount also refuses to GUESS between several accounts, which matters
     * more than it looks: picking the first row means planning one business's campaign
     * off another business's numbers, and those numbers look completely real.
     */
    const resolved = await resolveAdAccount({ supabase, userId, preferredAdAccountId });
    if (!resolved.integration) {
      if (resolved.needsChoice) {
        console.warn(
          `[loadPastMetaAdSets] ${resolved.accounts.length} ad accounts and no default (${resolved.reason}) — `
          + "skipping past-campaign history rather than reading an arbitrary account.",
        );
      }
      return null;
    }

    const accessToken = resolved.integration.access_token;
    const adAccountId = resolved.integration.ad_account_id;

    // Four parallel fetches. allSettled — partial success is acceptable for
    // relevance matching (we can still match on adset metadata even when
    // landing URLs failed). The 4th fetch grabs campaigns so we can map
    // each ad set back to its parent campaign NAME (the user-recognizable
    // label). Without this, the intro-summary block shows "All Audience Ad
    // Set" instead of the actual campaign name.
    const [adsetsResult, insightsResult, landingsResult, campaignsResult] = await Promise.allSettled([
      getAdSetsByAccount(accessToken, adAccountId),
      fetchAdsetInsightsBatched(accessToken, adAccountId, { datePreset: "maximum" }),
      fetchAdLandingsByAccount(accessToken, adAccountId),
      getCampaigns(accessToken, adAccountId, { datePreset: "maximum" }),
    ]);

    if (adsetsResult.status === "rejected") {
      console.warn("[strategist/loadPastMetaAdSets] adsets fetch failed:", adsetsResult.reason?.message);
      return null;
    }

    const adsets = adsetsResult.value || [];
    if (adsets.length === 0) return [];

    const insightsByAdsetId = new Map();
    if (insightsResult.status === "fulfilled" && Array.isArray(insightsResult.value)) {
      for (const row of insightsResult.value) {
        if (row.adset_id) insightsByAdsetId.set(row.adset_id, row);
      }
    } else if (insightsResult.status === "rejected") {
      console.warn("[strategist/loadPastMetaAdSets] insights fetch failed:", insightsResult.reason?.message);
    }

    // Group ads by adset_id; pick the FIRST ad per adset for landing URL.
    // Most ads in the same ad set point to the same landing URL — first is
    // good enough for relevance matching. (Top-by-spend would be slightly
    // more accurate but requires ad-level insights; the marginal improvement
    // doesn't justify the extra API call.)
    const adsByAdsetId = new Map();
    if (landingsResult.status === "fulfilled" && Array.isArray(landingsResult.value)) {
      for (const ad of landingsResult.value) {
        if (!ad.adset_id) continue;
        if (!adsByAdsetId.has(ad.adset_id)) adsByAdsetId.set(ad.adset_id, ad);
      }
    } else if (landingsResult.status === "rejected") {
      console.warn("[strategist/loadPastMetaAdSets] landings fetch failed:", landingsResult.reason?.message);
    }

    /**
     * Campaign lookup: each ad set carries a campaign_id, but the things that say
     * what the campaign WAS live on the parent — its name and its objective. Soft-fail
     * — if the campaigns fetch failed we fall back to nulls and the renderers degrade
     * to ad set names.
     *
     * ⚠️ THE OBJECTIVE WAS ALREADY IN HAND AND WAS BEING THROWN AWAY. `getCampaigns`
     * asks Meta for it (CAMPAIGN_FIELDS), `transformCampaign` maps it, and this loop
     * kept the name and dropped everything else — so every consumer of past performance
     * had to guess a campaign's purpose from its ad set's optimization goal or from
     * whatever happened to convert. Those are proxies. A campaign that ASKED Meta for
     * leads cannot price a sales plan even if a stray purchase landed in it, and until
     * now nothing downstream could tell the difference. `campaigns` has no objective
     * column and syncToDb discards this value too, so reading it here is the only way
     * it reaches anything without a migration.
     */
    const campaignById = new Map();
    if (campaignsResult.status === "fulfilled" && Array.isArray(campaignsResult.value)) {
      for (const c of campaignsResult.value) {
        if (c?.id) campaignById.set(c.id, c);
      }
    } else if (campaignsResult.status === "rejected") {
      console.warn("[strategist/loadPastMetaAdSets] campaigns fetch failed:", campaignsResult.reason?.message);
    }

    /**
     * ## ⚠️ WHICH PRODUCT THE OWNER SAID EACH CAMPAIGN WAS FOR
     *
     * `campaigns.product_id` is the tag behind the "Link a product" modal, and until
     * now nothing on the planning path read it: this loader touched Supabase only to
     * resolve the ad account, so every past campaign's product was inferred from its
     * top ad's landing URL and nothing else. relevanceMatcher's own comment claims it
     * matches "landing URL host or product_id" — it never had a product id to match.
     *
     * ⚠️ AND THE TAG IS ASYMMETRIC, WHICH IS THE WHOLE POINT. In production 16 of 17
     * Blot-built campaigns carry one and 1 of 94 IMPORTED ones does, because the import
     * path never sets it. So a tag PRESENT is strong evidence a human put it there, and
     * a tag ABSENT is worth almost nothing. Readers must never treat untagged as "not
     * this product" — see productVerdict in pastEvidence.js.
     */
    const taggedProductByMetaCampaignId = new Map();
    try {
      const ids = [...campaignById.keys()];
      if (ids.length) {
        const { data: tagged } = await supabase
          .from("campaigns")
          .select("meta_campaign_id, product_id")
          .eq("user_id", userId)
          .in("meta_campaign_id", ids)
          .not("product_id", "is", null);
        for (const row of tagged || []) {
          if (row.meta_campaign_id) taggedProductByMetaCampaignId.set(row.meta_campaign_id, row.product_id);
        }
      }
    } catch (err) {
      // A missing tag degrades to landing-URL inference, which is where this path
      // has been the whole time. It must never fail the load.
      console.warn("[strategist/loadPastMetaAdSets] product tag read failed:", err?.message);
    }

    // Assemble per-adset slim summaries. Filter to within maxAgeDays based
    // on adset start_time (or end_time, whichever is more recent).
    const cutoffMs = Date.now() - (maxAgeDays * 86400 * 1000);
    const enriched = [];
    for (const adset of adsets) {
      const startTime = adset.startTime || adset.start_time || null;
      const endTime = adset.endTime || adset.end_time || null;
      const lastTouched = endTime || startTime;
      if (lastTouched) {
        const lastTouchedMs = new Date(lastTouched).getTime();
        if (Number.isFinite(lastTouchedMs) && lastTouchedMs < cutoffMs) continue;
      }

      const insights = insightsByAdsetId.get(adset.id) || null;
      const topAd = adsByAdsetId.get(adset.id) || null;
      const campaignId = adset.campaignId || adset.campaign_id || null;
      const parent = campaignId ? campaignById.get(campaignId) || null : null;
      enriched.push(await buildPastAdSetSummary(adset, insights, topAd, {
        cache,
        cacheUpdates,
        campaignName: parent?.name || null,
        campaignObjective: parent?.objective || null,
        campaignObjectiveRaw: parent?.objectiveRaw || null,
        taggedProductId: campaignId ? taggedProductByMetaCampaignId.get(campaignId) || null : null,
      }));
    }

    // Cap at 100 by lifetime spend; relevance matcher pre-filter will trim
    // further to top 20 by recency × spend.
    enriched.sort((a, b) => (b.performance.spend_cents || 0) - (a.performance.spend_cents || 0));
    const top = enriched.slice(0, 100);
    console.log("[cpa-debug:loadPastMetaAdSets] loaded past ad sets");
    console.dir({
      total_adsets_from_meta: adsets.length,
      after_age_filter: enriched.length,
      returned_top_n: top.length,
      // Full performance picture per ad set so debug logs reflect what Blot
      // is actually consuming. cost_per_event is a number (dollars); event_type
      // is the separate column that disambiguates what that number means
      // ($7 cost-per-LEAD is fine, $7 cost-per-PURCHASE is heroic). The
      // optimization_event alone (OFFSITE_CONVERSIONS, LEAD_GENERATION) does
      // NOT disambiguate — that's why we keep event_type as its own field.
      sample_summary: top.slice(0, 5).map((a) => {
        const p = a.performance;
        const formatCents = (c) => c != null ? `$${(c / 100).toFixed(2)}` : null;
        const dollars = (c) => c != null ? Math.round(c) / 100 : null;
        return {
          ad_set_id: a.ad_set_id,
          opt_event: a.optimization_event,
          spend: `$${(p.spend_cents / 100).toFixed(0)}`,
          impressions: p.impressions,
          link_clicks: p.link_clicks,
          conversions: p.conversions,
          event_type: p.event_type,
          cost_per_event: dollars(p.cost_per_event_cents),
          cpm: formatCents(p.cpm_cents),
          ctr_pct: p.ctr_pct,
          cvr_pct: p.cvr_pct,
          learning_exited: p.learning_phase_exited,
          killed_in_learning: p.killed_in_learning,
          landing_url: a.top_ad?.landing_url,
          custom_audiences: a.audience_definition?.custom_audience_names,
        };
      }),
    }, { depth: null, colors: true });
    return top;
  } catch (err) {
    console.warn("[strategist/loadPastMetaAdSets]", err.message);
    return null;
  }
}

/**
 * Convert raw adset + batched insights + top-ad-landing into the slim
 * PastAdSet shape consumed by relevanceMatcher.
 *
 * Async because we resolve the top ad's landing URL through normalizeUrl /
 * resolveLandingUrl, which may follow a redirect for tracker URLs (one HEAD
 * request, cached for 30 days). Without redirect resolution, ads pointing
 * to trackers (linkly.io, internal /r/, etc.) would never match the user's
 * actual product URLs.
 */
async function buildPastAdSetSummary(adset, insights, topAd, {
  cache, cacheUpdates, campaignName = null,
  campaignObjective = null, campaignObjectiveRaw = null, taggedProductId = null,
} = {}) {
  const startTime = adset.startTime || adset.start_time || null;
  const endTime = adset.endTime || adset.end_time || null;
  const daysActive = computeDaysActive(startTime, endTime);

  // Funnel rates — derive when not present in insights actions.
  const spendCents = insights ? Math.round(parseFloat(insights.spend || 0) * 100) : 0;
  const impressions = insights ? parseInt(insights.impressions || 0, 10) : 0;
  const linkClicks = insights ? parseInt(insights.inline_link_clicks || insights.clicks || 0, 10) : 0;
  // Conversions + the EVENT TYPE that produced them. event_type is critical
  // for downstream projection: cost-per-lead from a LEAD_GENERATION campaign
  // is NOT cost-per-purchase. Consumers gate on event_type matching the
  // intended objective before treating cost_per_event as CPA.
  const { count: conversions, event_type: conversionEventType } = insights
    ? extractConversionsWithType(insights.actions)
    : { count: 0, event_type: "none" };

  const cpmCents = insights?.cpm > 0
    ? Math.round(parseFloat(insights.cpm) * 100)
    : (impressions > 0 ? Math.round((spendCents / impressions) * 1000) : null);
  const ctrPct = impressions > 0 && linkClicks > 0
    ? Math.round((linkClicks / impressions) * 10000) / 100
    : null;
  const cvrPct = linkClicks > 0 && conversions > 0
    ? Math.round((conversions / linkClicks) * 10000) / 100
    : null;
  // cost_per_event_cents — formerly cpa_cents. Renamed because the value is
  // cost-per-LEAD for LEAD_GENERATION campaigns, cost-per-PURCHASE for SALES,
  // etc. Calling it "cpa" implied a specific event type (purchase) regardless
  // of what was actually counted, which leaked lead-gen costs into purchase-
  // funnel projections. Consumers MUST check event_type before using.
  const costPerEventCents = conversions > 0
    ? Math.round(spendCents / conversions)
    : null;

  // Learning-phase exit: Meta's status === "ACTIVE" means exited; OR ≥ 50
  // conversions on this ad set is the documented threshold.
  const learningStatus = adset.learningStatus || adset.learning_stage_info?.status || null;
  const learningPhaseExited = learningStatus === "ACTIVE" || conversions >= 50;

  // Effective status — carry through so the recency calculation can treat
  // currently-running campaigns as fresh data (their data is current as of
  // today regardless of when the ad set started).
  const effectiveStatus = adset.effectiveStatus || adset.effective_status || null;
  const updatedTime = adset.updatedTime || adset.updated_time || null;

  // User-killed-early signal: ad set stopped (not ACTIVE) before exiting
  // learning phase, with real spend behind it (> $10). Behavioral signal —
  // not used in projection math, but exposed for the strategist to use when
  // framing budget recommendations ("you've killed prior tests early; commit
  // a budget that lets this one finish learning").
  const killedInLearning = effectiveStatus !== "ACTIVE"
    && !learningPhaseExited
    && spendCents > 1000;

  // Resolve the top ad's landing URL to a normalized comparable form. Tracker
  // URLs (linkly.io, internal /r/, etc.) get one redirect-follow attempt then
  // re-normalize. Result is cached 30d on metadata.strategist_cache.
  const urlResolution = topAd?.landing_url
    ? await resolveLandingUrl(topAd.landing_url, { cache, cacheUpdates })
    : { normalized_url: null, method: "unresolved" };

  // Audience definition — pull straight from the existing transform output.
  // We don't classify type (cold / lookalike / retention) here; relevance
  // matcher reasons about it from custom_audience_names + flexible_spec.
  const targeting = adset.targeting || null;
  const audienceDefinition = {
    type: "unknown", // AI fills via reasoning
    custom_audience_names: [],   // populated upstream when audience names are joined
    custom_audience_ids: Array.isArray(targeting?.customAudiences)
      ? targeting.customAudiences.map((c) => (typeof c === "string" ? c : c.id)).filter(Boolean)
      : [],
    excluded_custom_audience_ids: Array.isArray(targeting?.excludedCustomAudiences)
      ? targeting.excludedCustomAudiences.map((c) => (typeof c === "string" ? c : c.id)).filter(Boolean)
      : [],
    flexible_spec: targeting?.flexibleSpec || [],
    geo: extractGeo(targeting),
    age_range: {
      min: targeting?.ageMin || 18,
      max: targeting?.ageMax || 65,
    },
  };

  return {
    ad_set_id: adset.id,
    ad_set_name: adset.name || null,
    campaign_id: adset.campaignId || adset.campaign_id || null,
    campaign_name: campaignName,
    /**
     * What the campaign ASKED META FOR — the declared purpose, as opposed to
     * `optimization_event` (this ad set's goal) or `performance.event_type` (whatever
     * actually converted). Those two are proxies and they disagree with the objective
     * often enough to matter: a leads campaign that caught a stray purchase reads as
     * event_type "purchase" and is still not a sales campaign.
     */
    campaign_objective: campaignObjective,
    campaign_objective_raw: campaignObjectiveRaw,
    /**
     * The product the OWNER said this campaign was for, off `campaigns.product_id`.
     * ⚠️ null means UNTAGGED, never "a different product" — 93 of 94 imported
     * campaigns in production are untagged because the import path never sets it.
     */
    tagged_product_id: taggedProductId,
    effective_status: effectiveStatus,
    updated_time: updatedTime,
    dates_active: {
      start: startTime,
      end: endTime,
      days_active: daysActive,
    },
    audience_definition: audienceDefinition,
    optimization_event: adset.optimizationGoal || adset.optimization_goal || null,
    daily_budget_cents: adset.dailyBudget || (adset.daily_budget ? parseInt(adset.daily_budget, 10) : null),
    top_ad: topAd ? {
      landing_url: topAd.landing_url,
      normalized_landing_url: urlResolution.normalized_url,
      url_resolution_method: urlResolution.method,
      headline: topAd.headline,
      body_snippet: topAd.body_snippet,
    } : null,
    performance: {
      spend_cents: spendCents,
      impressions,
      link_clicks: linkClicks,
      conversions,
      // What KIND of conversion was counted. "purchase" | "lead" |
      // "complete_registration" | "subscribe" | "none". Downstream consumers
      // gate on this matching the intended objective.
      event_type: conversionEventType,
      cpm_cents: cpmCents,
      ctr_pct: ctrPct,
      cvr_pct: cvrPct,
      // Cost per the event_type above — NOT necessarily cost-per-purchase.
      // Consumers MUST gate on event_type === "purchase" before treating
      // this as CPA for a SALES projection.
      cost_per_event_cents: costPerEventCents,
      learning_phase_exited: learningPhaseExited,
      killed_in_learning: killedInLearning,
    },
  };
}

/**
 * Extract conversion count + the EVENT TYPE that produced it. The type matters
 * because cost-per-event is meaningful only when the event matches the
 * projection objective: cost-per-lead from a LEAD_GENERATION campaign cannot
 * project cost-per-PURCHASE for a SALES campaign. Downstream consumers gate
 * on event_type === "purchase" before using these numbers as CPA.
 *
 * Order matters — purchase is the strongest signal for SALES projection.
 * Lead-gen / subscribe / complete_registration only kick in if no purchase.
 */
function extractConversionsWithType(actions) {
  if (!Array.isArray(actions)) return { count: 0, event_type: "none" };
  const purchase = actions.find((a) => a.action_type === "purchase"
    || a.action_type === "offsite_conversion.fb_pixel_purchase"
    || a.action_type === "omni_purchase");
  if (purchase) return { count: parseInt(purchase.value, 10) || 0, event_type: "purchase" };
  const lead = actions.find((a) => a.action_type === "lead"
    || a.action_type === "offsite_conversion.fb_pixel_lead");
  if (lead) return { count: parseInt(lead.value, 10) || 0, event_type: "lead" };
  const reg = actions.find((a) => a.action_type === "complete_registration"
    || a.action_type === "offsite_conversion.fb_pixel_complete_registration");
  if (reg) return { count: parseInt(reg.value, 10) || 0, event_type: "complete_registration" };
  const sub = actions.find((a) => a.action_type === "subscribe"
    || a.action_type === "offsite_conversion.fb_pixel_subscribe");
  if (sub) return { count: parseInt(sub.value, 10) || 0, event_type: "subscribe" };
  return { count: 0, event_type: "none" };
}

// Backwards-compat shim — the existing call site uses just the count. New
// callers (or refactored consumers) should use extractConversionsWithType
// directly to also get event_type.
function extractPurchaseConversions(actions) {
  return extractConversionsWithType(actions).count;
}

function extractGeo(targeting) {
  if (!targeting) {
    return { countries: [], regions: [], cities: [], radius_miles: null };
  }
  const countries = (targeting.locations || [])
    .filter((l) => l.type === "country").map((l) => l.value).filter(Boolean);
  const regions = (targeting.locations || [])
    .filter((l) => l.type === "region")
    .map((l) => l.key || l.name || l.value).filter(Boolean);
  const cities = (targeting.locations || [])
    .filter((l) => l.type === "city")
    .map((l) => ({ name: l.name || null, radius: l.radius || null })).filter((c) => c.name);
  const radii = (targeting.locations || [])
    .filter((l) => l.type === "city" && Number.isFinite(l.radius))
    .map((l) => l.radius);
  const radius_miles = radii.length > 0 ? Math.max(...radii) : null;
  return { countries, regions, cities, radius_miles };
}

function computeDaysActive(startTime, endTime) {
  if (!startTime) return 0;
  const startMs = new Date(startTime).getTime();
  if (!Number.isFinite(startMs)) return 0;
  const endMs = endTime ? new Date(endTime).getTime() : Date.now();
  if (!Number.isFinite(endMs) || endMs < startMs) return 0;
  return Math.max(1, Math.round((endMs - startMs) / 86400000));
}

/**
 * Industry benchmarks — 7-layer cascade (this product → cross-industry
 * medians). Wraps the existing resolveBenchmarks pipeline. Always returns
 * something — falls through to cross-industry medians if nothing matches.
 */
export async function loadBenchmarks({ supabase, brandKit, businessProfile, geo, aovCents, dailyBudgetCents, objective }) {
  try {
    const benchmarks = await resolveBenchmarks({
      supabase,
      adPlatform: "meta",
      industry: brandKit?.industry || businessProfile?.industry || null,
      aovCents: aovCents || null,
      dailyBudgetCents: dailyBudgetCents || null,
      objective: objective || "SALES",
      geoRegion: geo ? deriveGeoRegion(geo) : null,
    });
    return benchmarks;
  } catch (err) {
    console.warn("[strategist/loadBenchmarks]", err.message);
    return null;
  }
}

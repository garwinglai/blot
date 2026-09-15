/**
 * Tier 1 loaders — always loaded into the strategist context, regardless of
 * mode. Cheap, summary-level signals that anchor the agent's mental model:
 * who is this user, what's their economics, what's connected.
 */

import { calculateBreakEvenCPA, calculateBreakEvenROAS } from "@/lib/ads/business/mathHelpers";
import { defaultAdAccountRow } from "@/lib/ads/meta/defaultAdAccount";

/**
 * Business identity. Synthesizes brand kit + business profile (sync, no I/O).
 * Address fields land via the separate loadBusinessLocation loader because
 * they live on business_profiles columns that aren't in the brandKit shape.
 */
export function loadBusiness({ brandKit, businessProfile }) {
  const name = brandKit?.business_name || null;
  const industry = (brandKit?.industry || businessProfile?.industry || null);
  const businessModel = businessProfile?.business_model || brandKit?.business_model || null;
  const description = brandKit?.business_description || brandKit?.description || null;
  const targetAudience = brandKit?.target_audience || null;
  const voice = brandKit?.brand_voice || null;
  const toneDescriptors = brandKit?.tone_descriptors || [];
  const valueProps = brandKit?.value_props || [];
  const wordsToAvoid = brandKit?.words_to_avoid || [];
  const tagline = brandKit?.tagline || null;
  const visualStyleTags = brandKit?.visual_style_tags || [];
  const brandColors = brandKit?.colors || brandKit?.brand_colors || null;
  const typography = brandKit?.typography || null;
  const sourceUrl = brandKit?.website_url || brandKit?.source_url || null;
  const learningSignals = brandKit?.learning_signals || null;
  const adGuidance = brandKit?.ad_guidance || null;
  const painPoints = brandKit?.pain_points || null;
  const useCases = brandKit?.use_cases || null;
  const brandVoiceExamples = brandKit?.brand_voice_examples || [];
  const restrictedTopics = brandKit?.restricted_topics || null;
  const brandStory = brandKit?.brand_story || null;
  const positioningNotes = brandKit?.positioning_notes || null;
  const keyMaterials = brandKit?.key_materials || null;
  const scrapedPages = brandKit?.scraped_pages || null;

  const hasIdentity = !!(name && industry);
  return {
    name, industry, business_model: businessModel,
    description, target_audience: targetAudience,
    voice, tone_descriptors: toneDescriptors,
    value_props: valueProps, words_to_avoid: wordsToAvoid,
    tagline, visual_style_tags: visualStyleTags,
    brand_colors: brandColors, typography,
    source_url: sourceUrl,
    learning_signals: learningSignals,
    ad_guidance: adGuidance,
    pain_points: painPoints,
    use_cases: useCases,
    brand_voice_examples: brandVoiceExamples,
    restricted_topics: restrictedTopics,
    brand_story: brandStory,
    positioning_notes: positioningNotes,
    key_materials: keyMaterials,
    scraped_pages: scrapedPages,
    confidence: hasIdentity ? "high" : (name ? "med" : "low"),
    source: "brand_kit",
  };
}

/**
 * Business location — address + place_id pulled directly from
 * business_profiles. Used to default geo targeting (country/region from
 * address country/region columns) and to surface to the LLM when relevant
 * (local service businesses, regional vs national defaults).
 *
 * Returns null on no row / error.
 */
export async function loadBusinessLocation({ supabase, userId }) {
  if (!supabase || !userId) return null;
  try {
    const { data } = await supabase
      .from("business_profiles")
      .select("address_line1, address_line2, city, region, postal_code, country, latitude, longitude, place_id, source_url, traffic_overview, traffic_sources, traffic_fetched_at, target_audience, business_description, campaign_defaults")
      .eq("user_id", userId)
      .maybeSingle();
    if (!data) return null;
    return {
      address: {
        line1: data.address_line1 || null,
        line2: data.address_line2 || null,
        city: data.city || null,
        region: data.region || null,
        postal_code: data.postal_code || null,
        country: data.country || null,
        latitude: data.latitude != null ? Number(data.latitude) : null,
        longitude: data.longitude != null ? Number(data.longitude) : null,
        place_id: data.place_id || null,
      },
      source_url: data.source_url || null,
      target_audience: data.target_audience || null,
      business_description: data.business_description || null,
      traffic_overview: data.traffic_overview || null,
      traffic_sources: data.traffic_sources || null,
      traffic_fetched_at: data.traffic_fetched_at || null,
      // Per-account campaign defaults set via "Save as default" checkbox on
      // intake cards. Shape: { geo: { intent, behavior }, pixel: { id, behavior } }
      // Each behavior is "use_default" when the user opted in. Read by the
      // strategist's first-turn seed to pre-populate working_draft.user_inputs
      // and skip the corresponding intake card.
      campaign_defaults: (data.campaign_defaults && typeof data.campaign_defaults === "object")
        ? data.campaign_defaults : {},
    };
  } catch (err) {
    console.warn("[strategist/loadBusinessLocation]", err.message);
    return null;
  }
}

/**
 * Economics headline — AOV, margin, LTV, repeat rate, derived break-even CPA.
 * Reads business_economics (authoritative when present) with brand kit
 * fallback. When break_even_cpa_cents is already cached on the row we use
 * it directly; otherwise compute from AOV × margin.
 *
 * Column names match the actual business_economics schema:
 *   aov_cents, aov_cents_override, profit_margin_percent,
 *   contribution_margin_percent, break_even_cpa_cents, break_even_roas,
 *   target_cpa_cents, target_roas, ltv_cents, repeat_purchase_rate_pct,
 *   return_rate_pct.
 */
export async function loadEconomics({ supabase, userId, brandKit }) {
  let row = null;
  try {
    const { data, error } = await supabase
      .from("business_economics")
      .select("aov_cents, aov_cents_override, aov_source, aov_sample_size, aov_window_days, aov_last_synced_at, profit_margin_percent, contribution_margin_percent, margin_source, break_even_cpa_cents, break_even_roas, target_cpa_cents, target_roas, ltv_cents, repeat_purchase_rate_pct, return_rate_pct, shipping_cost_cents, payment_processing_fee_pct, monthly_revenue_cents, monthly_order_count, revenue_currency, revenue_fetched_at, updated_at")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) console.warn("[strategist/loadEconomics] supabase error:", error.message);
    row = data || null;
  } catch (err) {
    console.warn("[strategist/loadEconomics]", err.message);
  }

  // AOV: business_economics override → business_economics base → brandKit
  const aovCents = row?.aov_cents_override
    ?? row?.aov_cents
    ?? brandKit?.aov_cents
    ?? null;
  // Margin: business_economics → brandKit (which already merges via buildBrandKit)
  const marginPct = row?.profit_margin_percent != null ? Number(row.profit_margin_percent)
    : (brandKit?.profit_margin_percent != null ? Number(brandKit.profit_margin_percent) : null);
  const contribMarginPct = row?.contribution_margin_percent != null
    ? Number(row.contribution_margin_percent)
    : null;
  const ltvCents = row?.ltv_cents ?? null;
  const repeatRatePct = row?.repeat_purchase_rate_pct != null
    ? Number(row.repeat_purchase_rate_pct)
    : null;
  const returnRatePct = row?.return_rate_pct != null
    ? Number(row.return_rate_pct)
    : null;

  // Prefer the cached break-even values when both present; else compute.
  const cachedBreakEvenCpa = row?.break_even_cpa_cents ?? null;
  const cachedBreakEvenRoas = row?.break_even_roas != null ? Number(row.break_even_roas) : null;
  const breakEvenCpaCents = cachedBreakEvenCpa
    ?? ((aovCents && marginPct) ? Math.round(calculateBreakEvenCPA(aovCents, marginPct)) : null);
  const breakEvenRoas = cachedBreakEvenRoas
    ?? (marginPct ? calculateBreakEvenROAS(marginPct) : null);

  const targetCpaCents = row?.target_cpa_cents ?? null;
  const targetRoas = row?.target_roas != null ? Number(row.target_roas) : null;

  return {
    aov_cents: aovCents,
    aov_cents_override: row?.aov_cents_override ?? null,
    aov_source: row?.aov_source || null,
    aov_sample_size: row?.aov_sample_size ?? null,
    aov_window_days: row?.aov_window_days ?? null,
    aov_last_synced_at: row?.aov_last_synced_at || null,
    margin_pct: marginPct,
    margin_source: row?.margin_source || null,
    contribution_margin_pct: contribMarginPct,
    ltv_cents: ltvCents,
    repeat_rate_pct: repeatRatePct,
    return_rate_pct: returnRatePct,
    shipping_cost_cents: row?.shipping_cost_cents ?? null,
    payment_processing_fee_pct: row?.payment_processing_fee_pct != null
      ? Number(row.payment_processing_fee_pct) : null,
    monthly_revenue_cents: row?.monthly_revenue_cents ?? null,
    monthly_order_count: row?.monthly_order_count ?? null,
    revenue_currency: row?.revenue_currency || null,
    revenue_fetched_at: row?.revenue_fetched_at || null,
    break_even_cpa_cents: breakEvenCpaCents,
    break_even_roas: breakEvenRoas,
    target_cpa_cents: targetCpaCents,
    target_roas: targetRoas,
    confidence: (aovCents && marginPct) ? "high" : (aovCents || marginPct ? "med" : "low"),
    source: row ? "business_economics" : (brandKit?.aov_cents || brandKit?.profit_margin_percent ? "brand_kit" : "missing"),
    as_of: row?.updated_at || null,
  };
}

/**
 * Setup counts — assets only. Campaign counts that matter for strategy
 * (calibration sample size, total Meta history) come from Meta API via
 * `loadCalibrated`. Blot's local `campaigns` table is just our drafts/
 * pushed state — not a strategy signal — so we don't surface it.
 *
 * Returns 0 on error so the LLM never has to disambiguate between
 * "no assets" and "we couldn't check" — log the actual error path instead.
 */
export async function loadCounts({ supabase, userId }) {
  if (!supabase || !userId) return { asset_count: 0 };
  try {
    const { count, error } = await supabase
      .from("assets").select("id", { count: "exact", head: true }).eq("user_id", userId);
    if (error) {
      console.warn("[strategist/loadCounts]", error.message);
      return { asset_count: 0 };
    }
    return { asset_count: count || 0 };
  } catch (err) {
    console.warn("[strategist/loadCounts]", err.message);
    return { asset_count: 0 };
  }
}

/**
 * Connection state — what integrations are wired up. Used by the agent to
 * decide whether to surface a `request_panel` button or ask in chat.
 */
export async function loadConnections({ supabase, userId, brandKit }) {
  const out = {
    has_brand_kit: !!brandKit,
    has_shopify: false,
    has_meta: false,
    has_pixel: false,
    has_business_economics: false,
  };

  try {
    const { data: integrations } = await supabase
      .from("user_integrations")
      .select("platform, is_active, ad_account_id, metadata")
      .eq("user_id", userId)
      .eq("is_active", true)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });
    const rows = integrations || [];
    out.has_shopify = rows.some((r) => r.platform === "shopify");
    // The default account's pixel. This used to be whichever Meta row the loop saw
    // last, so a second account with no pixel could read as "no pixel" on a live one.
    const account = defaultAdAccountRow(rows.filter((r) => r.platform === "meta"));
    out.has_meta = !!account;
    out.has_pixel = !!account?.metadata?.pixel_id;
    const { data: econ } = await supabase
      .from("business_economics")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();
    out.has_business_economics = !!econ;
  } catch (err) {
    console.warn("[strategist/loadConnections]", err.message);
  }

  return out;
}

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { parseTypographyFromStorage, formatTypographyForStorage } from "@/lib/utils/typography";
import { getOrCreateBusinessEconomics, upsertBusinessEconomics, getBusinessEconomics } from "@/lib/db/businessEconomics";

// GET /api/brand-kit - Fetch user's brand kit (business + branding data)
export async function GET() {
  try {
    const { user, error, supabase } = await getAuthUser();

    if (error) {
      return NextResponse.json({ error }, { status: 401 });
    }

    // Find or create business_profiles — prefer the row with data (last_scraped_at)
    let { data: businessProfile } = await supabase
      .from("business_profiles")
      .select("id, business_name, industry, business_description, target_audience, source_url, last_scraped_at, industry_benchmarks, benchmarks_fetched_at, address_line1, address_line2, city, region, postal_code, country, latitude, longitude, place_id")
      .eq("user_id", user.id)
      .order("last_scraped_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();

    if (!businessProfile) {
      const { data: newBp, error: createBpError } = await supabase
        .from("business_profiles")
        .insert({ user_id: user.id })
        .select("id, business_name, industry, business_description, target_audience, source_url, last_scraped_at, industry_benchmarks, benchmarks_fetched_at, address_line1, address_line2, city, region, postal_code, country, latitude, longitude, place_id")
        .single();

      if (createBpError) {
        console.error("Failed to create business profile:", createBpError);
        return NextResponse.json({ error: "Failed to create business profile" }, { status: 500 });
      }
      businessProfile = newBp;
    }

    // Load economics from business_economics (separate table from business_profiles)
    const economics = await getOrCreateBusinessEconomics(supabase, user.id, businessProfile.id);

    // Find or create branding record with ALL fields
    let { data: branding, error: brandingError } = await supabase
      .from("branding")
      .select("*")
      .eq("business_id", businessProfile.id)
      .single();

    if (brandingError?.code === "PGRST116") {
      const { data: newBranding, error: createBrandingError } = await supabase
        .from("branding")
        .insert({
          business_id: businessProfile.id,
          brand_colors: [],
          typography_styles: [],
          brand_voice: [],
          visual_style_tags: [],
          value_props: [],
          words_to_avoid: [],
        })
        .select("*")
        .single();

      if (createBrandingError) {
        console.error("Failed to create branding:", createBrandingError);
        return NextResponse.json({ error: "Failed to create branding" }, { status: 500 });
      }
      branding = newBranding;
    } else if (brandingError) {
      console.error("Failed to fetch branding:", brandingError);
      return NextResponse.json({ error: "Failed to fetch branding" }, { status: 500 });
    }

    // AOV resolution: prefer override, then synced AOV from economics table.
    // (Asset-derived AOV fallback was removed when assets.price_cents was dropped.)
    const aovOverride = economics?.aov_cents_override || null;
    const aovSynced = economics?.aov_cents || null;
    const resolvedAovCents = aovOverride || aovSynced || null;
    const profitMarginPercent = economics?.profit_margin_percent != null
      ? Number(economics.profit_margin_percent)
      : null;

    return NextResponse.json({
      id: branding.id,
      // Business context
      aov_cents: resolvedAovCents,
      profit_margin_percent: profitMarginPercent,
      business: {
        id: businessProfile.id,
        business_name: businessProfile.business_name || "",
        industry: businessProfile.industry || "",
        business_description: businessProfile.business_description || "",
        target_audience: businessProfile.target_audience || "",
        source_url: businessProfile.source_url || "",
        last_scraped_at: businessProfile.last_scraped_at || null,
        industry_benchmarks: businessProfile.industry_benchmarks || null,
        benchmarks_fetched_at: businessProfile.benchmarks_fetched_at || null,
        aov_cents_override: aovOverride,
        address: {
          line1: businessProfile.address_line1 || "",
          line2: businessProfile.address_line2 || "",
          city: businessProfile.city || "",
          region: businessProfile.region || "",
          postal_code: businessProfile.postal_code || "",
          country: businessProfile.country || "",
          lat: businessProfile.latitude ? Number(businessProfile.latitude) : null,
          lng: businessProfile.longitude ? Number(businessProfile.longitude) : null,
          place_id: businessProfile.place_id || "",
        },
        aov_cents_computed: aovSynced,
        aov_source: economics?.aov_source || null,
        aov_sample_size: economics?.aov_sample_size || null,
        aov_window_days: economics?.aov_window_days || null,
        aov_breakdown: economics?.aov_breakdown || {},
        aov_last_synced_at: economics?.aov_last_synced_at || null,
        profit_margin_percent: profitMarginPercent,
        margin_source: economics?.margin_source || null,
      },
      // Visual identity
      brand_colors: branding.brand_colors || [],
      typography_styles: parseTypographyFromStorage(branding.typography_styles),
      visual_style_tags: branding.visual_style_tags || [],
      // Voice
      brand_voice: branding.brand_voice || [],
      // Messaging
      tagline: branding.tagline || "",
      value_props: branding.value_props || [],
      words_to_avoid: branding.words_to_avoid || [],
    });
  } catch (error) {
    console.error("Brand kit GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/brand-kit - Update brand kit (business + branding data)
export async function POST(request) {
  try {
    const { user, error, supabase } = await getAuthUser();

    if (error) {
      return NextResponse.json({ error }, { status: 401 });
    }

    const body = await request.json();
    const {
      // Business fields
      business,
      // Branding fields
      brand_colors,
      typography_styles,
      visual_style_tags,
      brand_voice,
      tagline,
      value_props,
      words_to_avoid,
    } = body;

    // Get business profile — prefer the row with data
    const { data: businessProfile } = await supabase
      .from("business_profiles")
      .select("id")
      .eq("user_id", user.id)
      .order("last_scraped_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();

    if (!businessProfile) {
      return NextResponse.json({ error: "Business profile not found" }, { status: 404 });
    }

    // Update business_profiles if business data provided.
    // Economics fields (aov_cents_override, profit_margin_percent) are split
    // into a separate write against business_economics.
    if (business) {
      const businessUpdate = { updated_at: new Date().toISOString() };
      if (business.business_name !== undefined) businessUpdate.business_name = business.business_name;
      if (business.industry !== undefined) businessUpdate.industry = business.industry;
      if (business.business_description !== undefined) businessUpdate.business_description = business.business_description;
      if (business.target_audience !== undefined) businessUpdate.target_audience = business.target_audience;
      if (business.source_url !== undefined) businessUpdate.source_url = business.source_url;
      if (business.last_scraped_at !== undefined) businessUpdate.last_scraped_at = business.last_scraped_at;
      // Address: accept either individual fields OR a nested `address` object.
      // The intake geo step sends a nested object after the user picks a place
      // from Google autocomplete; the brand kit settings form may send either.
      const addr = business.address ?? business;
      if (addr.line1 !== undefined || addr.address_line1 !== undefined) businessUpdate.address_line1 = addr.line1 ?? addr.address_line1;
      if (addr.line2 !== undefined || addr.address_line2 !== undefined) businessUpdate.address_line2 = addr.line2 ?? addr.address_line2;
      if (addr.city !== undefined) businessUpdate.city = addr.city;
      if (addr.region !== undefined) businessUpdate.region = addr.region;
      if (addr.postal_code !== undefined) businessUpdate.postal_code = addr.postal_code;
      if (addr.country !== undefined) businessUpdate.country = addr.country;
      if (addr.lat !== undefined || addr.latitude !== undefined) businessUpdate.latitude = addr.lat ?? addr.latitude;
      if (addr.lng !== undefined || addr.longitude !== undefined) businessUpdate.longitude = addr.lng ?? addr.longitude;
      if (addr.place_id !== undefined) businessUpdate.place_id = addr.place_id;
      const { error: businessUpdateError } = await supabase
        .from("business_profiles")
        .update(businessUpdate)
        .eq("id", businessProfile.id);

      if (businessUpdateError) {
        console.error("Failed to update business profile:", businessUpdateError);
      }

      // Split economics fields into business_economics. Only flip aov_source
      // to "manual" when the override value actually changes — otherwise an
      // unrelated brand kit save (e.g. setting business_name post-scrape)
      // that happens to spread the existing aov_cents_override forward would
      // silently clobber the Shopify-sourced provenance.
      const economicsUpdate = {};
      if (business.aov_cents_override !== undefined) {
        let prevOverride = null;
        try {
          const existing = await getBusinessEconomics(supabase, user.id);
          prevOverride = existing?.aov_cents_override ?? null;
        } catch {
          // If the lookup fails we err on the side of NOT flipping the badge
          // — provenance noise is worse than a missed manual flip.
        }
        economicsUpdate.aov_cents_override = business.aov_cents_override;
        if (prevOverride !== business.aov_cents_override) {
          economicsUpdate.aov_source = "manual";
        }
      }
      if (business.profit_margin_percent !== undefined) {
        economicsUpdate.profit_margin_percent = business.profit_margin_percent;
        economicsUpdate.margin_source = "manual";
      }
      if (Object.keys(economicsUpdate).length > 0) {
        try {
          await upsertBusinessEconomics(supabase, user.id, businessProfile.id, economicsUpdate);
        } catch (economicsError) {
          console.error("Failed to update business economics:", economicsError);
        }
      }
    }

    // Build branding update object with only provided fields
    const brandingUpdate = { updated_at: new Date().toISOString() };
    if (brand_colors !== undefined) brandingUpdate.brand_colors = brand_colors;
    if (typography_styles !== undefined) {
      brandingUpdate.typography_styles = formatTypographyForStorage(typography_styles);
    }
    if (visual_style_tags !== undefined) brandingUpdate.visual_style_tags = visual_style_tags;
    if (brand_voice !== undefined) brandingUpdate.brand_voice = brand_voice;
    if (tagline !== undefined) brandingUpdate.tagline = tagline;
    if (value_props !== undefined) brandingUpdate.value_props = value_props;
    if (words_to_avoid !== undefined) brandingUpdate.words_to_avoid = words_to_avoid;

    // Update branding record
    const { data: branding, error: updateError } = await supabase
      .from("branding")
      .update(brandingUpdate)
      .eq("business_id", businessProfile.id)
      .select("*")
      .single();

    if (updateError) {
      console.error("Failed to update branding:", updateError);
      return NextResponse.json({ error: "Failed to update branding" }, { status: 500 });
    }

    // Fetch updated business profile for response (economics fields come from
    // business_economics, not business_profiles)
    const { data: updatedBusiness } = await supabase
      .from("business_profiles")
      .select("id, business_name, industry, business_description, target_audience, source_url, last_scraped_at")
      .eq("id", businessProfile.id)
      .single();
    const updatedEconomics = await getOrCreateBusinessEconomics(supabase, user.id, businessProfile.id);

    return NextResponse.json({
      id: branding.id,
      business: {
        id: updatedBusiness?.id || businessProfile.id,
        business_name: updatedBusiness?.business_name || "",
        industry: updatedBusiness?.industry || "",
        business_description: updatedBusiness?.business_description || "",
        target_audience: updatedBusiness?.target_audience || "",
        source_url: updatedBusiness?.source_url || "",
        last_scraped_at: updatedBusiness?.last_scraped_at || null,
        aov_cents_override: updatedEconomics?.aov_cents_override || null,
        profit_margin_percent: updatedEconomics?.profit_margin_percent != null ? Number(updatedEconomics.profit_margin_percent) : null,
      },
      brand_colors: branding.brand_colors || [],
      typography_styles: parseTypographyFromStorage(branding.typography_styles),
      visual_style_tags: branding.visual_style_tags || [],
      brand_voice: branding.brand_voice || [],
      tagline: branding.tagline || "",
      value_props: branding.value_props || [],
      words_to_avoid: branding.words_to_avoid || [],
    });
  } catch (error) {
    console.error("Brand kit POST error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

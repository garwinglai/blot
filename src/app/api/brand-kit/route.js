import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { parseTypographyFromStorage, formatTypographyForStorage } from "@/lib/utils/typography";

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
      .select("id, business_name, industry, business_description, target_audience, source_url, last_scraped_at, industry_benchmarks, benchmarks_fetched_at, profit_margin_percent, aov_cents_override, address_line1, address_line2, city, region, postal_code, country, latitude, longitude, place_id")
      .eq("user_id", user.id)
      .order("last_scraped_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();

    if (!businessProfile) {
      const { data: newBp, error: createBpError } = await supabase
        .from("business_profiles")
        .insert({ user_id: user.id })
        .select("id, business_name, industry, business_description, target_audience, source_url, last_scraped_at, industry_benchmarks, benchmarks_fetched_at, profit_margin_percent, aov_cents_override, address_line1, address_line2, city, region, postal_code, country, latitude, longitude, place_id")
        .single();

      if (createBpError) {
        console.error("Failed to create business profile:", createBpError);
        return NextResponse.json({ error: "Failed to create business profile" }, { status: 500 });
      }
      businessProfile = newBp;
    }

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

    // Compute AOV from product assets as fallback for the override
    let computedAovCents = null;
    if (!businessProfile.aov_cents_override) {
      const { data: productAssets } = await supabase
        .from("assets")
        .select("price_cents")
        .eq("user_id", user.id)
        .eq("asset_category", "product")
        .gt("price_cents", 0);
      if (productAssets?.length > 0) {
        computedAovCents = Math.round(productAssets.reduce((s, a) => s + a.price_cents, 0) / productAssets.length);
      }
    }

    return NextResponse.json({
      id: branding.id,
      // Business context
      aov_cents: businessProfile.aov_cents_override || computedAovCents || null,
      profit_margin_percent: businessProfile.profit_margin_percent ? Number(businessProfile.profit_margin_percent) : null,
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
        aov_cents_override: businessProfile.aov_cents_override || null,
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
        aov_cents_computed: computedAovCents,
        profit_margin_percent: businessProfile.profit_margin_percent ? Number(businessProfile.profit_margin_percent) : null,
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

    // Update business_profiles if business data provided
    if (business) {
      const businessUpdate = { updated_at: new Date().toISOString() };
      if (business.business_name !== undefined) businessUpdate.business_name = business.business_name;
      if (business.industry !== undefined) businessUpdate.industry = business.industry;
      if (business.business_description !== undefined) businessUpdate.business_description = business.business_description;
      if (business.target_audience !== undefined) businessUpdate.target_audience = business.target_audience;
      if (business.source_url !== undefined) businessUpdate.source_url = business.source_url;
      if (business.last_scraped_at !== undefined) businessUpdate.last_scraped_at = business.last_scraped_at;
      if (business.aov_cents_override !== undefined) businessUpdate.aov_cents_override = business.aov_cents_override;
      if (business.profit_margin_percent !== undefined) businessUpdate.profit_margin_percent = business.profit_margin_percent;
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

    // Fetch updated business profile for response
    const { data: updatedBusiness } = await supabase
      .from("business_profiles")
      .select("id, business_name, industry, business_description, target_audience, source_url, last_scraped_at, aov_cents_override, profit_margin_percent")
      .eq("id", businessProfile.id)
      .single();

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
        aov_cents_override: updatedBusiness?.aov_cents_override || null,
        profit_margin_percent: updatedBusiness?.profit_margin_percent ? Number(updatedBusiness.profit_margin_percent) : null,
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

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

    // Find or create business_profiles with ALL fields
    let { data: businessProfile, error: bpError } = await supabase
      .from("business_profiles")
      .select("id, business_name, industry, business_description, target_audience, source_url, profit_margin_percent")
      .eq("user_id", user.id)
      .single();

    if (bpError?.code === "PGRST116") {
      const { data: newBp, error: createBpError } = await supabase
        .from("business_profiles")
        .insert({ user_id: user.id })
        .select("id, business_name, industry, business_description, target_audience, source_url, profit_margin_percent")
        .single();

      if (createBpError) {
        console.error("Failed to create business profile:", createBpError);
        return NextResponse.json({ error: "Failed to create business profile" }, { status: 500 });
      }
      businessProfile = newBp;
    } else if (bpError) {
      console.error("Failed to fetch business profile:", bpError);
      return NextResponse.json({ error: "Failed to fetch business profile" }, { status: 500 });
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

    return NextResponse.json({
      id: branding.id,
      // Business context
      business: {
        business_name: businessProfile.business_name || "",
        industry: businessProfile.industry || "",
        business_description: businessProfile.business_description || "",
        target_audience: businessProfile.target_audience || "",
        source_url: businessProfile.source_url || "",
        profit_margin_percent: businessProfile.profit_margin_percent || null,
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

    // Get business profile
    const { data: businessProfile, error: bpError } = await supabase
      .from("business_profiles")
      .select("id")
      .eq("user_id", user.id)
      .single();

    if (bpError) {
      console.error("Failed to fetch business profile:", bpError);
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
      if (business.profit_margin_percent !== undefined) businessUpdate.profit_margin_percent = business.profit_margin_percent;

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
      .select("business_name, industry, business_description, target_audience, source_url, profit_margin_percent")
      .eq("id", businessProfile.id)
      .single();

    return NextResponse.json({
      id: branding.id,
      business: {
        business_name: updatedBusiness?.business_name || "",
        industry: updatedBusiness?.industry || "",
        business_description: updatedBusiness?.business_description || "",
        target_audience: updatedBusiness?.target_audience || "",
        source_url: updatedBusiness?.source_url || "",
        profit_margin_percent: updatedBusiness?.profit_margin_percent || null,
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

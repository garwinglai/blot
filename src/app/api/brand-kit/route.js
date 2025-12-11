import { NextResponse } from "next/server";
import { createClient } from "@/services/database/server";

// GET /api/brand-kit - Fetch user's brand kit
export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Find or create business_profiles
    let { data: businessProfile, error: bpError } = await supabase
      .from("business_profiles")
      .select("id")
      .eq("user_id", user.id)
      .single();

    if (bpError?.code === "PGRST116") {
      // No business profile exists, create one
      const { data: newBp, error: createBpError } = await supabase
        .from("business_profiles")
        .insert({ user_id: user.id })
        .select("id")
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

    // Find or create branding record
    let { data: branding, error: brandingError } = await supabase
      .from("branding")
      .select("*")
      .eq("business_id", businessProfile.id)
      .single();

    if (brandingError?.code === "PGRST116") {
      // No branding record exists, create one
      const { data: newBranding, error: createBrandingError } = await supabase
        .from("branding")
        .insert({
          business_id: businessProfile.id,
          brand_colors: [],
          typography_styles: [],
          brand_voice: [],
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

    // Parse typography from stored format [mode, ...values] back to { mode, values }
    const storedTypography = branding.typography_styles || [];
    let typography_styles;
    if (storedTypography.length > 0 && (storedTypography[0] === "styles" || storedTypography[0] === "fonts")) {
      // New format: [mode, ...values]
      typography_styles = {
        mode: storedTypography[0],
        values: storedTypography.slice(1),
      };
    } else {
      // Old format: plain array of style names, treat as styles mode
      typography_styles = {
        mode: "styles",
        values: storedTypography,
      };
    }

    return NextResponse.json({
      id: branding.id,
      brand_colors: branding.brand_colors || [],
      typography_styles,
      brand_voice: branding.brand_voice || [],
    });
  } catch (error) {
    console.error("Brand kit GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/brand-kit - Update brand kit
export async function POST(request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { brand_colors, typography_styles, brand_voice } = body;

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

    // Build update object with only provided fields
    const updateData = { updated_at: new Date().toISOString() };
    if (brand_colors !== undefined) updateData.brand_colors = brand_colors;
    if (typography_styles !== undefined) {
      // Convert { mode, values } to [mode, ...values] for DB storage
      if (typography_styles.mode && Array.isArray(typography_styles.values)) {
        updateData.typography_styles = [typography_styles.mode, ...typography_styles.values];
      } else {
        // Fallback for old format (plain array)
        updateData.typography_styles = typography_styles;
      }
    }
    if (brand_voice !== undefined) updateData.brand_voice = brand_voice;

    // Update branding record
    const { data: branding, error: updateError } = await supabase
      .from("branding")
      .update(updateData)
      .eq("business_id", businessProfile.id)
      .select("*")
      .single();

    if (updateError) {
      console.error("Failed to update branding:", updateError);
      return NextResponse.json({ error: "Failed to update branding" }, { status: 500 });
    }

    // Parse typography from stored format [mode, ...values] back to { mode, values }
    const storedTypography = branding.typography_styles || [];
    let parsedTypography;
    if (storedTypography.length > 0 && (storedTypography[0] === "styles" || storedTypography[0] === "fonts")) {
      parsedTypography = {
        mode: storedTypography[0],
        values: storedTypography.slice(1),
      };
    } else {
      parsedTypography = {
        mode: "styles",
        values: storedTypography,
      };
    }

    return NextResponse.json({
      id: branding.id,
      brand_colors: branding.brand_colors || [],
      typography_styles: parsedTypography,
      brand_voice: branding.brand_voice || [],
    });
  } catch (error) {
    console.error("Brand kit POST error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

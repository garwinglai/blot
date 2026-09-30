import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { parseTypographyFromStorage, formatTypographyForStorage } from "@/lib/utils/typography";
import { cleanValueProps } from "@/lib/brand/whatYouSell";
import { clampLocks, normalizeLocks } from "@/lib/brand/lockedFields";
import { updateBranding } from "@/services/brand/brandingLocks";
import { getOrCreateBusinessEconomics, upsertBusinessEconomics, getBusinessEconomics } from "@/lib/db/businessEconomics";

const BUSINESS_PROFILE_SELECT =
  "id, business_name, industry, business_description, target_audience, source_url, last_scraped_at, industry_benchmarks, benchmarks_fetched_at, address_line1, address_line2, city, region, postal_code, country, latitude, longitude, place_id";

// Builds the canonical brand kit response by re-fetching business_profile,
// economics, and branding for the given businessProfileId. Both GET and POST
// must return the exact same shape — see useBrandKit.autoSave which writes the
// response back into the SWR cache; any drift wipes fields client-side.
//
// If the branding row is missing (cold path — first ever load), this function
// inserts one and re-fetches. That keeps the warm path to a single parallel
// wave instead of paying for an existence-check round-trip on every request.
async function buildBrandKitResponse(supabase, userId, businessProfileId) {
  const [bpResult, brandingResult, economics] = await Promise.all([
    supabase.from("business_profiles").select(BUSINESS_PROFILE_SELECT).eq("id", businessProfileId).single(),
    supabase.from("branding").select("*").eq("business_id", businessProfileId).maybeSingle(),
    getOrCreateBusinessEconomics(supabase, userId, businessProfileId),
  ]);

  const businessProfile = bpResult.data;
  let branding = brandingResult.data;
  if (!businessProfile) {
    throw new Error("Failed to load brand kit records");
  }
  if (!branding) {
    const { data: created, error: createErr } = await supabase
      .from("branding")
      .insert({
        business_id: businessProfileId,
        brand_colors: [],
        typography_styles: [],
        brand_voice: [],
        visual_style_tags: [],
        value_props: [],
        words_to_avoid: [],
      })
      .select("*")
      .single();
    if (createErr) throw createErr;
    branding = created;
  }

  const aovOverride = economics?.aov_cents_override || null;
  const aovSynced = economics?.aov_cents || null;
  const resolvedAovCents = aovOverride || aovSynced || null;
  const profitMarginPercent = economics?.profit_margin_percent != null
    ? Number(economics.profit_margin_percent)
    : null;

  return {
    id: branding.id,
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
    brand_colors: branding.brand_colors || [],
    typography_styles: parseTypographyFromStorage(branding.typography_styles),
    visual_style_tags: branding.visual_style_tags || [],
    brand_voice: branding.brand_voice || [],
    value_props: branding.value_props || [],
    words_to_avoid: branding.words_to_avoid || [],
    // Angle feedstock for the LLM creative pipeline.
    positioning_notes: branding.positioning_notes || "",
    restricted_topics: branding.restricted_topics || [],
    brand_voice_examples: branding.brand_voice_examples || [],
    // What a website re-import must leave alone. {} until the column exists.
    locked_fields: normalizeLocks(branding.locked_fields),
  };
}

// GET /api/brand-kit - Fetch user's brand kit (business + branding data)
export async function GET() {
  try {
    const { user, error, supabase } = await getAuthUser();

    if (error) {
      return NextResponse.json({ error }, { status: 401 });
    }

    // Find or create business_profiles — prefer the row with data (last_scraped_at).
    // Branding existence is handled inside buildBrandKitResponse to keep the
    // warm path to a single parallel wave (bp + branding + economics).
    let { data: businessProfile } = await supabase
      .from("business_profiles")
      .select("id")
      .eq("user_id", user.id)
      .order("last_scraped_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();

    if (!businessProfile) {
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
    }

    return NextResponse.json(await buildBrandKitResponse(supabase, user.id, businessProfile.id));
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
      value_props,
      words_to_avoid,
      // Angle feedstock
      positioning_notes,
      restricted_topics,
      brand_voice_examples,
      locked_fields,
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
      // Prefer the primary key when it's PRESENT (even if null). `??` would
      // coalesce an explicit null away, so clearing an address (Remove sends
      // lat:null) would leave orphaned coordinates.
      if (addr.line1 !== undefined) businessUpdate.address_line1 = addr.line1;
      else if (addr.address_line1 !== undefined) businessUpdate.address_line1 = addr.address_line1;
      if (addr.line2 !== undefined) businessUpdate.address_line2 = addr.line2;
      else if (addr.address_line2 !== undefined) businessUpdate.address_line2 = addr.address_line2;
      if (addr.city !== undefined) businessUpdate.city = addr.city;
      if (addr.region !== undefined) businessUpdate.region = addr.region;
      if (addr.postal_code !== undefined) businessUpdate.postal_code = addr.postal_code;
      if (addr.country !== undefined) businessUpdate.country = addr.country;
      if (addr.lat !== undefined) businessUpdate.latitude = addr.lat;
      else if (addr.latitude !== undefined) businessUpdate.latitude = addr.latitude;
      if (addr.lng !== undefined) businessUpdate.longitude = addr.lng;
      else if (addr.longitude !== undefined) businessUpdate.longitude = addr.longitude;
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
    // Edited on the brand kit's "What you sell" tab, so clamped like any typed field.
    if (value_props !== undefined) brandingUpdate.value_props = cleanValueProps(value_props);
    if (words_to_avoid !== undefined) brandingUpdate.words_to_avoid = words_to_avoid;
    // Feedstock fields. Each is independent so partial updates from the panel
    // don't clobber sibling fields.
    if (positioning_notes !== undefined) brandingUpdate.positioning_notes = positioning_notes;
    if (restricted_topics !== undefined) brandingUpdate.restricted_topics = restricted_topics;
    if (brand_voice_examples !== undefined) brandingUpdate.brand_voice_examples = brand_voice_examples;

    // Locks are clamped to known fields, and an item lock to an item the list
    // holds after this save.
    if (locked_fields !== undefined) {
      let items = brandingUpdate.value_props;
      if (items === undefined) {
        const { data: current } = await supabase
          .from("branding").select("value_props").eq("business_id", businessProfile.id).maybeSingle();
        items = current?.value_props || [];
      }
      brandingUpdate.locked_fields = clampLocks(locked_fields, items);
    }

    const { error: updateError } = await updateBranding(supabase, brandingUpdate, "business_id", businessProfile.id);

    if (updateError) {
      console.error("Failed to update branding:", updateError);
      return NextResponse.json({ error: "Failed to update branding" }, { status: 500 });
    }

    return NextResponse.json(await buildBrandKitResponse(supabase, user.id, businessProfile.id));
  } catch (error) {
    console.error("Brand kit POST error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

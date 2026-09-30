/**
 * Write a brand read into the account. The other half of analyzeBrandFromUrl.
 *
 * ⚠️ EXTRACTED FROM api/brand-kit/import/route.js, WHICH IS NOW ONE OF TWO
 * CALLERS. The second is the pre-signup claim: a visitor at /start has their
 * brand read before they have an account, and at signup that stored JSON has to
 * land in exactly the same columns the import route would have written. Two
 * copies of "how a brand kit is stored" is how a claimed account ends up subtly
 * different from an imported one — a missing neutral colour, a feedstock field
 * that overwrites instead of merging — and the difference only ever shows up
 * later, in an ad that looks wrong for reasons nobody can trace.
 *
 * ⚠️ THE LOGO IS A SEPARATE EXPORT ON PURPOSE. The import route fires it in
 * parallel with image classification, one phase before the database writes, and
 * folding it in here would serialise a fetch that currently costs no wall clock.
 * The claim calls both, in whatever order suits it.
 *
 * ⚠️ NOTHING HERE THROWS ON A PARTIAL FAILURE. A brand kit that saved its
 * business row and lost its colours is worth far more than an error, especially
 * on the claim path where the alternative is a new account with nothing in it
 * and no way to get the analysis back.
 */

import { lookupIndustryBenchmarks } from "@/playbooks/industryBenchmarks";
import { mergeFeedstock } from "@/services/firecrawl/deriveBrandFeedstock";
import { cleanTagline, cleanValueProps } from "@/lib/brand/whatYouSell";
import { getImageExtension } from "@/services/assets";

/** Logo import error codes, for debugging a failure that is deliberately non-fatal. */
export const LOGO_ERROR = {
  FETCH_TIMEOUT: "fetch_timeout",
  FETCH_FAILED: "fetch_failed",
  TOO_LARGE: "too_large",
  TOO_SMALL: "too_small",
  INVALID_TYPE: "invalid_type",
  UPLOAD_FAILED: "upload_failed",
  URL_GENERATION_FAILED: "url_generation_failed",
  DB_INSERT_FAILED: "db_insert_failed",
};

/**
 * Fetch a logo from the brand's own site and save it as the account's logo asset.
 * Returns { success, data, error } rather than throwing.
 */
export async function fetchAndSaveLogo(logoUrl, userId, businessName, supabase) {
  try {
    // Some origins accept the connection and then never answer. Without this the
    // whole import hangs on somebody else's server.
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    let response;
    try {
      response = await fetch(logoUrl, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; Blot.dev/1.0)" },
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
    } catch (fetchError) {
      clearTimeout(timeoutId);
      const errorCode = fetchError.name === "AbortError" ? LOGO_ERROR.FETCH_TIMEOUT : LOGO_ERROR.FETCH_FAILED;
      console.error(`[Logo Import] ${errorCode}:`, fetchError.message);
      return { success: false, data: null, error: { code: errorCode, message: fetchError.message } };
    }

    if (!response.ok) {
      console.error("[Logo Import] Failed to fetch:", response.status);
      return { success: false, data: null, error: { code: LOGO_ERROR.FETCH_FAILED, message: `HTTP ${response.status}` } };
    }

    const contentType = response.headers.get("content-type");
    const buffer = Buffer.from(await response.arrayBuffer());

    if (buffer.length > 5 * 1024 * 1024) {
      console.warn("[Logo Import] Logo too large:", buffer.length);
      return { success: false, data: null, error: { code: LOGO_ERROR.TOO_LARGE, message: `${(buffer.length / 1024 / 1024).toFixed(2)}MB exceeds 5MB limit` } };
    }

    // Under 100 bytes is a tracking pixel or a broken response, not a logo.
    if (buffer.length < 100) {
      console.warn("[Logo Import] Logo too small:", buffer.length);
      return { success: false, data: null, error: { code: LOGO_ERROR.TOO_SMALL, message: `${buffer.length} bytes (minimum 100)` } };
    }

    const ext = getImageExtension(logoUrl, contentType);
    const sanitizedName = (businessName || "brand")
      .replace(/[^a-zA-Z0-9\-]/g, "_")
      .replace(/_+/g, "_")
      .slice(0, 30);
    const fileName = `${sanitizedName}_logo${ext}`;
    const storagePath = `${userId}/${Date.now()}_${fileName}`;

    const isValidImage = contentType?.startsWith("image/") || ext !== ".ico";
    if (!isValidImage) {
      console.warn("[Logo Import] Invalid image type:", contentType);
      return { success: false, data: null, error: { code: LOGO_ERROR.INVALID_TYPE, message: `Content-Type: ${contentType}` } };
    }

    const { error: uploadError } = await supabase.storage
      .from("assets")
      .upload(storagePath, buffer, { contentType: contentType || "image/png", upsert: false });

    if (uploadError) {
      console.error("[Logo Import] Storage upload error:", uploadError);
      return { success: false, data: null, error: { code: LOGO_ERROR.UPLOAD_FAILED, message: uploadError.message } };
    }

    const { data: signedUrlData, error: urlError } = await supabase.storage
      .from("assets")
      .createSignedUrl(storagePath, 31536000);

    if (urlError) {
      console.error("[Logo Import] Signed URL error:", urlError);
      await supabase.storage.from("assets").remove([storagePath]);
      return { success: false, data: null, error: { code: LOGO_ERROR.URL_GENERATION_FAILED, message: urlError.message } };
    }

    // Demote existing logos so only the newest carries is_logo. AFTER the upload
    // succeeds, so a failed fetch never strips the logo they already had.
    await supabase.from("assets").update({ is_logo: false }).eq("user_id", userId).eq("is_logo", true);

    const { data: asset, error: dbError } = await supabase
      .from("assets")
      .insert({
        user_id: userId,
        file_name: fileName,
        file_type: "image",
        file_size: buffer.length,
        storage_path: storagePath,
        mime_type: contentType || "image/png",
        is_logo: true,
        source_url: logoUrl,
      })
      .select()
      .single();

    if (dbError) {
      console.error("[Logo Import] Database insert error:", dbError);
      await supabase.storage.from("assets").remove([storagePath]);
      return { success: false, data: null, error: { code: LOGO_ERROR.DB_INSERT_FAILED, message: dbError.message } };
    }

    return { success: true, data: { id: asset.id, file_name: fileName, url: signedUrlData.signedUrl }, error: null };
  } catch (error) {
    console.error("[Logo Import] Unexpected error:", error.message);
    return { success: false, data: null, error: { code: "unexpected", message: error.message } };
  }
}

const EMPTY_BRANDING = {
  brand_colors: [],
  typography_styles: [],
  brand_voice: [],
  visual_style_tags: [],
  value_props: [],
  words_to_avoid: [],
};

/**
 * The account's business profile row, creating it and its branding row if this
 * is the first read.
 *
 * ⚠️ THE 23505 BRANCH IS NOT DEFENSIVE PROGRAMMING, IT IS A REAL RACE. Shopify
 * hydration runs alongside the brand import during onboarding and both create
 * this row. Whichever loses gets a unique-constraint violation and has to
 * re-read rather than fail.
 */
export async function ensureBusinessProfile(supabase, userId) {
  const { data: existing, error } = await supabase
    .from("business_profiles")
    .select("id")
    .eq("user_id", userId)
    .order("last_scraped_at", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();

  if (error) console.error("[persistBrandKit] business profile read failed:", error.message);
  let profile = existing;

  if (!profile) {
    const { data: created, error: createError } = await supabase
      .from("business_profiles")
      .insert({ user_id: userId })
      .select("id")
      .single();

    if (createError) {
      if (createError.code === "23505") {
        const { data: refetched } = await supabase
          .from("business_profiles")
          .select("id")
          .eq("user_id", userId)
          .limit(1)
          .maybeSingle();
        profile = refetched;
      } else {
        console.error("[persistBrandKit] business profile create failed:", createError.message);
        return null;
      }
    } else {
      profile = created;
      await supabase.from("branding").insert({ business_id: created.id, ...EMPTY_BRANDING });
    }
  }

  if (!profile) return null;

  // The branding row can be missing even when the profile is not — Shopify
  // hydration creates the profile alone.
  const { data: branding } = await supabase
    .from("branding")
    .select("id")
    .eq("business_id", profile.id)
    .maybeSingle();
  if (!branding) {
    await supabase.from("branding").insert({ business_id: profile.id, ...EMPTY_BRANDING });
  }

  return profile;
}

/**
 * Write the analysis into business_profiles + branding.
 *
 * @param {Object}  p
 * @param {Object}  p.supabase            caller's client (RLS applies) or admin
 * @param {string}  p.userId
 * @param {string}  p.url                 the site that was read
 * @param {Object}  p.analysis            analyzeBrandFromUrl().analysis
 * @param {Object} [p.visualProfile]
 * @param {Object} [p.adGuidance]
 * @param {Object} [p.feedstock]          deriveBrandFeedstock output, or null
 * @param {Array}  [p.scrapedPages]
 * @param {string} [p.homepageScreenshotUrl]
 * @param {string} [p.photographyStyle]
 * @param {boolean}[p.hasProductImages]
 * @param {string} [p.businessProfileId]  when the caller already resolved it
 * @returns {Promise<{businessProfileId: string|null}>}
 */
export async function persistBrandKit({
  supabase,
  userId,
  url,
  analysis = {},
  visualProfile = {},
  adGuidance = {},
  feedstock = null,
  scrapedPages = [],
  homepageScreenshotUrl = null,
  photographyStyle = null,
  hasProductImages = false,
  businessProfileId = null,
}) {
  const profileId = businessProfileId || (await ensureBusinessProfile(supabase, userId))?.id || null;
  if (!profileId) return { businessProfileId: null };

  const work = [];

  work.push(
    supabase
      .from("business_profiles")
      .update({
        business_name: analysis.business_name || null,
        industry: analysis.industry || null,
        business_description: analysis.business_description || null,
        target_audience: analysis.target_audience || null,
        has_product_images: hasProductImages,
        source_url: url,
        last_scraped_at: new Date().toISOString(),
      })
      .eq("id", profileId),
  );

  // Curated benchmarks for the industry, when we have any. Never fatal — a
  // missing benchmark costs a comparison, not the brand kit.
  work.push(
    (async () => {
      try {
        const curated = analysis.industry ? lookupIndustryBenchmarks(analysis.industry) : null;
        if (curated) {
          await supabase
            .from("business_profiles")
            .update({ industry_benchmarks: curated, benchmarks_fetched_at: new Date().toISOString() })
            .eq("id", profileId);
        }
      } catch (e) {
        console.log("[persistBrandKit] benchmark lookup skipped:", e.message);
      }
    })(),
  );

  work.push(
    supabase
      .from("branding")
      .select("id, positioning_notes, brand_voice_examples")
      .eq("business_id", profileId)
      .single()
      .then(({ data: brandingRecord }) => {
        if (!brandingRecord) return null;

        const update = {
          photography_style: photographyStyle,
          visual_profile: visualProfile,
          ad_guidance: adGuidance,
          scraped_pages: scrapedPages,
          homepage_screenshot_url: homepageScreenshotUrl,
        };

        if (Array.isArray(analysis.colors) && analysis.colors.length) {
          update.brand_colors = {
            primary: analysis.colors[0] ? [{ hex: analysis.colors[0] }] : [null],
            secondary: analysis.colors[1] ? [{ hex: analysis.colors[1] }] : [null],
            // ⚠️ THE COLOUR THE BRAND'S OWN PAGES SIT ON, and it used to be thrown
            // away. The analyser keeps neutrals out of PRIMARY/SECONDARY, which is
            // right — they are not accents. Nothing then captured them, so a white
            // site with two accent colours was recorded as a brand that IS those two
            // colours, and every generated ad was painted edge to edge in them.
            // Live 2026-08-19 on blot.dev.
            ...(analysis.ground_color ? { neutral: [{ hex: analysis.ground_color }] } : {}),
          };
        }
        if (analysis.typography_hints?.length) {
          update.typography_styles = ["styles", ...analysis.typography_hints];
        }
        if (analysis.voice && Object.keys(analysis.voice).length) {
          update.brand_voice = Object.values(analysis.voice);
        }
        // Clamped like an owner's edit, so the "What you sell" tab never opens
        // on more than it lets anyone save.
        if (analysis.tagline) update.tagline = cleanTagline(analysis.tagline);
        if (analysis.value_props?.length) update.value_props = cleanValueProps(analysis.value_props);
        if (analysis.words_to_avoid?.length) update.words_to_avoid = analysis.words_to_avoid;

        // ⚠️ MERGED, NEVER OVERWRITTEN. User edits win and derived values fill the
        // gaps, so a re-import can never clobber hand-curated copy. On the claim
        // path the existing row is empty, so this is a plain write — but the rule
        // has to be the same rule, or the two paths mean different things.
        if (feedstock && !feedstock.declined) {
          const merged = mergeFeedstock(brandingRecord, feedstock);
          update.positioning_notes = merged.positioning_notes;
          update.brand_voice_examples = merged.brand_voice_examples;
        }

        return supabase.from("branding").update(update).eq("id", brandingRecord.id);
      }),
  );

  await Promise.all(work);
  return { businessProfileId: profileId };
}

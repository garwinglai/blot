/**
 * Saved Competitor Ads API
 * GET  /api/research/saved  — list current user's saved ads (most recent first)
 * POST /api/research/saved  — save a competitor ad (idempotent per (user, meta_ad_id))
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { storeCreativeThumbnail } from "@/lib/research/thumbnailStore";
import { upsertReferenceAsset } from "@/lib/research/referenceAsset";

export async function GET() {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data, error } = await supabase
      .from("saved_competitor_ads")
      .select("id, meta_ad_id, search_term, ad_data, saved_at")
      .eq("user_id", user.id)
      .order("saved_at", { ascending: false });

    if (error) {
      console.error("[research/saved GET] DB error:", error);
      return NextResponse.json({ error: "Failed to load saved ads" }, { status: 500 });
    }

    return NextResponse.json({ ads: data || [] });
  } catch (err) {
    console.error("[research/saved GET] error:", err);
    return NextResponse.json({ error: err?.message || "Failed to load saved ads" }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { meta_ad_id, search_term, ad_data } = body || {};

    if (!meta_ad_id || typeof meta_ad_id !== "string") {
      return NextResponse.json({ error: "meta_ad_id required" }, { status: 400 });
    }
    if (!ad_data || typeof ad_data !== "object") {
      return NextResponse.json({ error: "ad_data required" }, { status: 400 });
    }

    // Copy the creative into our own bucket so the saved ad survives Meta's
    // signed-url expiry (ads carry creative_image_url; the image_url fallback
    // covers legacy rows). Best-effort: on failure we save with the live url.
    const isAd = typeof ad_data.creative_image_url === "string" && ad_data.creative_image_url;
    const srcUrl = isAd ? ad_data.creative_image_url : ad_data.image_url;
    if (srcUrl) {
      let stored = await storeCreativeThumbnail(supabase, user.id, {
        key: meta_ad_id,
        imageUrl: srcUrl,
      });
      // A VIDEO ad's creative url is not an image, so the store rejects it and
      // nothing gets copied — which used to mean half the saved ads (14 of 28 on
      // a typical search) never reached the asset library and could not be tagged
      // in chat. Its poster frame can be, and a still is the only thing an image
      // model could use as a reference anyway, so fall back to that.
      if (!stored && typeof ad_data.creative_thumb_url === "string" && ad_data.creative_thumb_url) {
        stored = await storeCreativeThumbnail(supabase, user.id, {
          key: meta_ad_id,
          imageUrl: ad_data.creative_thumb_url,
        });
      }
      if (stored) {
        if (isAd) {
          ad_data.creative_image_url_original = srcUrl;
          ad_data.creative_image_url = stored.url;
        } else {
          ad_data.image_url_original = srcUrl;
          ad_data.image_url = stored.url;
        }
        ad_data.thumb_path = stored.path; // for GC on unsave
        ad_data.thumb_mime = stored.mime;
        ad_data.thumb_bytes = stored.bytes;
      }
    }

    // Mirror it into the asset library so the owner can tag it with `@`/`#` in
    // chat. Saving is the explicit act that earns this; browsing and dragging
    // stay reference-only. Tagged so it can never be bound as the owner's own ad
    // creative — see lib/assets/competitorReference.js.
    let mirrored = false;
    if (ad_data.thumb_path) {
      const asset = await upsertReferenceAsset(supabase, user.id, {
        storagePath: ad_data.thumb_path,
        mimeType: ad_data.thumb_mime || null,
        byteSize: ad_data.thumb_bytes || 0,
        pageName: ad_data.page_name || null,
        searchTerm: search_term || null,
        sourceUrl: ad_data.creative_image_url_original || ad_data.image_url_original || srcUrl || null,
      });
      mirrored = Boolean(asset?.id);
    }

    // Idempotent: re-saving the same ad returns the existing row instead of
    // erroring on the (user_id, meta_ad_id) unique constraint.
    const { data, error } = await supabase
      .from("saved_competitor_ads")
      .upsert(
        {
          user_id: user.id,
          meta_ad_id,
          search_term: search_term || null,
          ad_data,
        },
        { onConflict: "user_id,meta_ad_id", ignoreDuplicates: false },
      )
      .select("id, meta_ad_id, search_term, ad_data, saved_at")
      .single();

    if (error) {
      console.error("[research/saved POST] DB error:", error);
      return NextResponse.json({ error: "Failed to save ad" }, { status: 500 });
    }

    // `mirrored` tells the client whether the ad really is in the asset library.
    // The panel confirms "Saved to assets" optimistically on the click, so a
    // false claim has to be correctable — an ad that saved but did not mirror is
    // bookmarked and NOT taggable, which is a different outcome to report.
    return NextResponse.json({ ad: data, mirrored });
  } catch (err) {
    console.error("[research/saved POST] error:", err);
    return NextResponse.json({ error: err?.message || "Failed to save ad" }, { status: 500 });
  }
}

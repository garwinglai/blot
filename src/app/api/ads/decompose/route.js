import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { checkDailyLimit, incrementUsage } from "@/lib/utils/rateLimit";
import { decomposeImage } from "@/services/fal";

/**
 * POST /api/ads/decompose
 * Decompose an ad image into editable layers
 */
export async function POST(request) {
  // Check rate limit
  const falLimit = checkDailyLimit("fal_generations");
  if (!falLimit.allowed) {
    return NextResponse.json(
      {
        error: "Daily generation limit reached",
        message: `Platform has used ${falLimit.current} of ${falLimit.limit} daily generations.`,
      },
      { status: 429 }
    );
  }

  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  try {
    const { adId } = await request.json();

    if (!adId) {
      return NextResponse.json({ error: "Ad ID required" }, { status: 400 });
    }

    // Get the ad
    const { data: ad, error: fetchError } = await supabase
      .from("generated_ads")
      .select("*")
      .eq("id", adId)
      .eq("user_id", user.id)
      .single();

    if (fetchError || !ad) {
      return NextResponse.json({ error: "Ad not found" }, { status: 404 });
    }

    if (!ad.image_url) {
      return NextResponse.json({ error: "Ad has no image" }, { status: 400 });
    }

    // Update status to decomposing
    await supabase
      .from("generated_ads")
      .update({ status: "decomposed" })
      .eq("id", adId);

    // Decompose image using fal.ai (extracts foreground + inpaints background)
    const result = await decomposeImage(ad.image_url);
    // Count as 2 generations (birefnet + flux fill)
    incrementUsage("fal_generations");
    incrementUsage("fal_generations");

    // Storage paths - use creatives bucket to avoid ad blockers
    const bgStoragePath = `${user.id}/${adId}/layers/background.png`;
    const fgStoragePath = `${user.id}/${adId}/layers/foreground.png`;

    // Upload inpainted background to storage
    const bgResponse = await fetch(result.background.url);
    const bgBlob = await bgResponse.blob();

    await supabase.storage.from("creatives").upload(bgStoragePath, bgBlob, {
      contentType: "image/png",
      upsert: true,
    });

    // Upload foreground layer to storage
    const fgResponse = await fetch(result.foreground.url);
    const fgBlob = await fgResponse.blob();

    await supabase.storage.from("creatives").upload(fgStoragePath, fgBlob, {
      contentType: "image/png",
      upsert: true,
    });

    // Get public URLs (creatives bucket is public)
    const { data: bgUrlData } = supabase.storage
      .from("creatives")
      .getPublicUrl(bgStoragePath);

    const { data: fgUrlData } = supabase.storage
      .from("creatives")
      .getPublicUrl(fgStoragePath);

    // Create layer records - background is inpainted (no subject), foreground is extracted subject
    const layers = [
      {
        ad_id: adId,
        layer_order: 0,
        name: "Background",
        image_url: bgUrlData?.publicUrl || result.background.url,
        storage_path: bgStoragePath,
        layer_type: "background",
        transform: {
          x: 0,
          y: 0,
          width: ad.image_width || 1024,
          height: ad.image_height || 768,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
        },
      },
      {
        ad_id: adId,
        layer_order: 1,
        name: "Foreground",
        image_url: fgUrlData?.publicUrl || result.foreground.url,
        storage_path: fgStoragePath,
        layer_type: "foreground",
        transform: {
          x: 0,
          y: 0,
          width: result.foreground.width || ad.image_width || 1024,
          height: result.foreground.height || ad.image_height || 768,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
        },
      },
    ];

    const { data: insertedLayers, error: insertError } = await supabase
      .from("ad_layers")
      .insert(layers)
      .select();

    if (insertError) throw insertError;

    return NextResponse.json({
      layers: insertedLayers,
      requestId: result.requestId,
    });
  } catch (err) {
    console.error("Error decomposing ad:", err);
    return NextResponse.json(
      { error: err.message || "Failed to decompose ad" },
      { status: 500 }
    );
  }
}

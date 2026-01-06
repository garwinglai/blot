import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { decomposeImage } from "@/services/fal";

/**
 * POST /api/ads/[id]/layers/add
 * Add an asset as a new layer to an ad (with optional background removal)
 */
export async function POST(request, { params }) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  const { id: adId } = await params;

  try {
    const { assetUrl, removeBackground = true, assetName = "Asset" } = await request.json();

    if (!assetUrl) {
      return NextResponse.json(
        { error: "Asset URL is required" },
        { status: 400 }
      );
    }

    // Verify ad belongs to user
    const { data: ad, error: adError } = await supabase
      .from("generated_ads")
      .select("id, user_id")
      .eq("id", adId)
      .eq("user_id", user.id)
      .single();

    if (adError || !ad) {
      return NextResponse.json(
        { error: "Ad not found" },
        { status: 404 }
      );
    }

    let finalUrl = assetUrl;
    let storagePath = null;

    // Optionally remove background using birefnet
    if (removeBackground) {
      try {
        const { foreground } = await decomposeImage(assetUrl);

        // Upload processed image to storage
        const imageResponse = await fetch(foreground.url);
        const imageBlob = await imageResponse.blob();

        const layerId = crypto.randomUUID();
        storagePath = `ads/${user.id}/${adId}/layers/${layerId}.png`;

        const { error: uploadError } = await supabase.storage
          .from("assets")
          .upload(storagePath, imageBlob, {
            contentType: "image/png",
            upsert: true,
          });

        if (!uploadError) {
          const { data: signedUrlData } = await supabase.storage
            .from("assets")
            .createSignedUrl(storagePath, 60 * 60 * 24 * 365); // 1 year

          if (signedUrlData?.signedUrl) {
            finalUrl = signedUrlData.signedUrl;
          }
        }
      } catch (bgError) {
        console.error("Background removal failed, using original:", bgError);
        // Continue with original URL if background removal fails
      }
    }

    // Get the next layer order
    const { data: existingLayers } = await supabase
      .from("ad_layers")
      .select("layer_order")
      .eq("ad_id", adId)
      .order("layer_order", { ascending: false })
      .limit(1);

    const nextOrder = (existingLayers?.[0]?.layer_order ?? -1) + 1;

    // Create the new layer
    const { data: layer, error: layerError } = await supabase
      .from("ad_layers")
      .insert({
        ad_id: adId,
        image_url: finalUrl,
        storage_path: storagePath,
        layer_order: nextOrder,
        name: assetName || "Asset Layer",
        layer_type: "image",
        is_visible: true,
        opacity: 1.0,
        transform: {
          x: 50,
          y: 50,
          width: 200,
          height: 200,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
        },
        metadata: {
          source: "asset",
          backgroundRemoved: removeBackground,
        },
      })
      .select()
      .single();

    if (layerError) throw layerError;

    // Update ad status to editing
    await supabase
      .from("generated_ads")
      .update({ status: "editing" })
      .eq("id", adId);

    return NextResponse.json({ layer });
  } catch (err) {
    console.error("Error adding asset layer:", err);
    return NextResponse.json(
      { error: err.message || "Failed to add asset layer" },
      { status: 500 }
    );
  }
}

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { checkDailyLimit, incrementUsage } from "@/lib/utils/rateLimit";
import { editLayer } from "@/services/fal";
import { uploadImageToFal } from "@/services/fal/generate";

/**
 * POST /api/ads/inpaint
 * Apply localized AI edits to an image using a mask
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
    const { adId, layerId, prompt, maskDataUrl } = await request.json();

    if (!adId || !prompt || !maskDataUrl) {
      return NextResponse.json(
        { error: "Ad ID, prompt, and mask are required" },
        { status: 400 }
      );
    }

    // Get the ad and verify ownership
    const { data: ad, error: fetchError } = await supabase
      .from("generated_ads")
      .select("*")
      .eq("id", adId)
      .eq("user_id", user.id)
      .single();

    if (fetchError || !ad) {
      return NextResponse.json({ error: "Ad not found" }, { status: 404 });
    }

    // Get the layer to edit (base layer)
    let imageUrl = ad.image_url;
    if (layerId) {
      const { data: layer } = await supabase
        .from("ad_layers")
        .select("*")
        .eq("id", layerId)
        .eq("ad_id", adId)
        .single();

      if (layer?.image_url) {
        imageUrl = layer.image_url;
      }
    }

    // Upload both the image and mask to fal.ai
    console.log("Uploading mask to fal.ai storage...");
    const falMaskUrl = await uploadImageToFal(maskDataUrl);
    console.log("Mask uploaded:", falMaskUrl);

    // Also upload the image if it's from Supabase (might be signed URL)
    console.log("Uploading image to fal.ai storage...");
    const falImageUrl = await uploadImageToFal(imageUrl);
    console.log("Image uploaded:", falImageUrl);

    // Apply inpainting
    console.log("Applying inpaint with prompt:", prompt);
    console.log("Image dimensions:", ad.image_width, "x", ad.image_height);
    const result = await editLayer({
      imageUrl: falImageUrl,
      maskUrl: falMaskUrl,
      prompt,
    });

    incrementUsage("fal_generations");

    // Upload result to Supabase storage
    const storagePath = `${user.id}/${adId}/edited-${Date.now()}.png`;

    const imageResponse = await fetch(result.image.url);
    const imageBlob = await imageResponse.blob();

    await supabase.storage.from("creatives").upload(storagePath, imageBlob, {
      contentType: "image/png",
      upsert: true,
    });

    // Get public URL
    const { data: urlData } = supabase.storage
      .from("creatives")
      .getPublicUrl(storagePath);

    const newImageUrl = urlData?.publicUrl || result.image.url;

    // Update the base layer with the new image
    if (layerId) {
      await supabase
        .from("ad_layers")
        .update({
          image_url: newImageUrl,
          storage_path: storagePath,
          metadata: {
            lastEdit: {
              prompt,
              editType: "inpaint",
              timestamp: new Date().toISOString(),
            },
          },
          updated_at: new Date().toISOString(),
        })
        .eq("id", layerId);
    }

    // Also update the main ad image
    await supabase
      .from("generated_ads")
      .update({
        image_url: newImageUrl,
        updated_at: new Date().toISOString(),
      })
      .eq("id", adId);

    return NextResponse.json({
      success: true,
      imageUrl: newImageUrl,
      requestId: result.requestId,
    });
  } catch (err) {
    console.error("Error inpainting:", err);
    return NextResponse.json(
      { error: err.message || "Failed to apply edit" },
      { status: 500 }
    );
  }
}

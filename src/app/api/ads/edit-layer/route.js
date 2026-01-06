import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { checkDailyLimit, incrementUsage } from "@/lib/utils/rateLimit";
import { editLayer, editImage } from "@/services/fal";

/**
 * POST /api/ads/edit-layer
 * Edit a layer using AI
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
    const { layerId, adId, prompt, maskUrl, editType = "inpaint" } =
      await request.json();

    if (!layerId || !adId || !prompt) {
      return NextResponse.json(
        { error: "Layer ID, Ad ID, and prompt are required" },
        { status: 400 }
      );
    }

    // Get the layer
    const { data: layer, error: fetchError } = await supabase
      .from("ad_layers")
      .select("*, generated_ads!inner(user_id)")
      .eq("id", layerId)
      .eq("ad_id", adId)
      .single();

    if (fetchError || !layer) {
      return NextResponse.json({ error: "Layer not found" }, { status: 404 });
    }

    // Verify ownership
    if (layer.generated_ads.user_id !== user.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    let result;

    if (editType === "inpaint" && maskUrl) {
      // Inpainting with mask
      result = await editLayer({
        imageUrl: layer.image_url,
        maskUrl,
        prompt,
      });
    } else {
      // Image-to-image transformation
      result = await editImage({
        imageUrl: layer.image_url,
        prompt,
        strength: 0.7,
      });
    }

    incrementUsage("fal_generations");

    // Upload new layer image to storage
    const storagePath = `ads/${user.id}/${adId}/layers/${layerId}-edited-${Date.now()}.png`;

    const imageResponse = await fetch(result.image.url);
    const imageBlob = await imageResponse.blob();

    await supabase.storage.from("assets").upload(storagePath, imageBlob, {
      contentType: "image/png",
      upsert: true,
    });

    // Get signed URL
    const { data: signedUrlData } = await supabase.storage
      .from("assets")
      .createSignedUrl(storagePath, 60 * 60 * 24 * 365);

    const newImageUrl = signedUrlData?.signedUrl || result.image.url;

    // Update layer with new image
    const { data: updatedLayer, error: updateError } = await supabase
      .from("ad_layers")
      .update({
        image_url: newImageUrl,
        storage_path: storagePath,
        metadata: {
          ...layer.metadata,
          lastEdit: {
            prompt,
            editType,
            timestamp: new Date().toISOString(),
          },
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", layerId)
      .select()
      .single();

    if (updateError) throw updateError;

    return NextResponse.json({
      layer: updatedLayer,
      requestId: result.requestId,
    });
  } catch (err) {
    console.error("Error editing layer:", err);
    return NextResponse.json(
      { error: err.message || "Failed to edit layer" },
      { status: 500 }
    );
  }
}

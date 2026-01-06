import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { checkDailyLimit, incrementUsage } from "@/lib/utils/rateLimit";
import { generateImage, generateWithReferences, IMAGE_SIZES } from "@/services/fal";

/**
 * POST /api/ads/generate
 * Generate an ad image using fal.ai Flux Pro
 */
export async function POST(request) {
  // Check rate limit before processing
  const falLimit = checkDailyLimit("fal_generations");
  if (!falLimit.allowed) {
    return NextResponse.json(
      {
        error: "Daily generation limit reached",
        message: `Platform has used ${falLimit.current} of ${falLimit.limit} daily generations. Try again tomorrow.`,
      },
      { status: 429 }
    );
  }

  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  try {
    const {
      prompt,
      imageSize = "landscape",
      referenceImageUrls = [],
    } = await request.json();

    console.log("Generate request:", {
      prompt: prompt?.substring(0, 50) + "...",
      imageSize,
      referenceImageUrls,
      hasReferences: referenceImageUrls?.length > 0,
    });

    if (!prompt || prompt.trim().length < 3) {
      return NextResponse.json(
        { error: "Prompt must be at least 3 characters" },
        { status: 400 }
      );
    }

    // Validate image size
    const sizeConfig = IMAGE_SIZES[imageSize];
    if (!sizeConfig) {
      return NextResponse.json(
        { error: "Invalid image size" },
        { status: 400 }
      );
    }

    // Check if we have reference images
    const hasReferences = referenceImageUrls && referenceImageUrls.length > 0;

    // Append instruction to avoid generating text in the image
    // Text will be added as editable layers after generation
    const generationPrompt = `${prompt}. IMPORTANT: Do not include any text, words, letters, or typography in the image. Create a clean visual without any text overlays.`;

    // Create initial ad record with 'generating' status
    const { data: ad, error: insertError } = await supabase
      .from("generated_ads")
      .insert({
        user_id: user.id,
        original_prompt: prompt,
        status: "generating",
        image_width: sizeConfig.width,
        image_height: sizeConfig.height,
        metadata: {
          imageSize,
          hasReferences,
          referenceCount: referenceImageUrls.length,
        },
      })
      .select()
      .single();

    if (insertError) throw insertError;

    // Generate image with fal.ai
    // With references: uses nano-banana-pro/edit
    // Without references: uses nano-banana-pro
    const result = hasReferences
      ? await generateWithReferences({
          prompt: generationPrompt,
          imageUrls: referenceImageUrls,
          imageSize,
        })
      : await generateImage({
          prompt: generationPrompt,
          imageSize,
        });

    // Track usage after successful generation
    incrementUsage("fal_generations");

    console.log("fal.ai result:", JSON.stringify(result, null, 2));

    if (!result.images || result.images.length === 0) {
      throw new Error("No images returned from generation");
    }

    const generatedImage = result.images[0];

    // Upload image to Supabase storage
    // Note: Using 'generated' bucket and 'source.png' to avoid ad-blocker false positives
    const storagePath = `${user.id}/${ad.id}/source.png`;

    // Fetch image and upload to storage
    const imageResponse = await fetch(generatedImage.url);
    const imageBlob = await imageResponse.blob();

    const { error: uploadError } = await supabase.storage
      .from("creatives")
      .upload(storagePath, imageBlob, {
        contentType: "image/png",
        upsert: true,
      });

    if (uploadError) {
      console.error("Storage upload error:", uploadError);
      // Continue without storage - use fal.ai URL directly
    }

    // Generate signed URL for the stored image (or use public URL since bucket is public)
    let imageUrl = generatedImage.url;
    if (!uploadError) {
      const { data: publicUrlData } = supabase.storage
        .from("creatives")
        .getPublicUrl(storagePath);

      if (publicUrlData?.publicUrl) {
        imageUrl = publicUrlData.publicUrl;
      }
    }

    // Update ad record with image URL and status
    const { data: updatedAd, error: updateError } = await supabase
      .from("generated_ads")
      .update({
        image_url: imageUrl,
        storage_path: uploadError ? null : storagePath,
        status: "generated",
        fal_request_id: result.requestId,
      })
      .eq("id", ad.id)
      .select()
      .single();

    if (updateError) throw updateError;

    return NextResponse.json({ ad: updatedAd });
  } catch (err) {
    console.error("Error generating ad:", err);
    return NextResponse.json(
      { error: err.message || "Failed to generate ad" },
      { status: 500 }
    );
  }
}

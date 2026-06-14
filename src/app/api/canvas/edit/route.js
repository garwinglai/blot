import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { inpaintRegion, editImage, uploadToFal } from "@/services/fal";

/**
 * POST /api/canvas/edit — apply an AI edit to the image.
 * Body: { imageUrl, prompt, maskUrl? }.
 *   - WITH a maskUrl (Brush / Smart Select) → masked inpaint (flux fill):
 *     only the selected region changes. Brush masks arrive as data URLs and are
 *     uploaded to Fal first; Smart Select masks are already Fal URLs.
 *   - WITHOUT a maskUrl → whole-image edit/generation (nano-banana), using the
 *     image as a reference. This is the "put my product on a beach" path.
 * Returns { imageUrl } of the result.
 */
export async function POST(request) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  try {
    let { imageUrl, maskUrl, prompt } = await request.json();
    if (!imageUrl || !prompt?.trim()) {
      return NextResponse.json({ error: "Image and instruction are required." }, { status: 400 });
    }

    // Fal can't fetch data URLs — upload any inline image to Fal storage.
    if (imageUrl.startsWith("data:")) imageUrl = await uploadToFal(imageUrl);

    const meter = { userId: user.id, supabase, action: "image" };

    let result;
    if (maskUrl) {
      if (maskUrl.startsWith("data:")) maskUrl = await uploadToFal(maskUrl);
      result = await inpaintRegion({ imageUrl, maskUrl, prompt, meter });
    } else {
      // Whole-image edit/generation from the current image + instruction.
      result = await editImage({ imageUrls: [imageUrl], instruction: prompt, meter });
    }

    if (!result.ok) {
      const status = result.outOfCredits ? 402 : 502;
      return NextResponse.json(
        { error: result.error, suggestion: result.suggestion, outOfCredits: result.outOfCredits },
        { status }
      );
    }
    return NextResponse.json({ imageUrl: result.url });
  } catch (e) {
    return NextResponse.json({ error: e.message || "Failed to apply edit" }, { status: 500 });
  }
}

/**
 * Ad Generation API — DEPRECATED
 *
 * POST /api/ads/generate
 *
 * The v1 and v2 pipelines have been removed. Use the chat-based image
 * generation (smart_image_gen / generate_ad_image) via the home chat instead.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function GET() {
  return NextResponse.json(
    {
      deprecated: true,
      message:
        "This pipeline has been removed. Use the chat-based image generation instead.",
      steps: [],
    },
    { status: 410 }
  );
}

export async function POST() {
  const { error } = await getAuthUser();
  if (error) {
    return NextResponse.json({ error }, { status: 401 });
  }
  return NextResponse.json(
    {
      error:
        "Ad generation has moved to the Home chat. Go to Home and describe what you want—Blot will generate it.",
      deprecated: true,
    },
    { status: 410 }
  );
}

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { segmentObject } from "@/services/fal";

/**
 * POST /api/canvas/segment — Smart Select. Takes a click point and returns a
 * mask of the object under it (white = object), for the Canvas studio.
 * Body: { imageUrl, point: { x, y } } in IMAGE pixel coordinates.
 */
export async function POST(request) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  try {
    const { imageUrl, point } = await request.json();
    const result = await segmentObject({
      imageUrl,
      point,
      meter: { userId: user.id, supabase, action: "image" },
    });
    if (!result.ok) {
      const status = result.outOfCredits ? 402 : 502;
      return NextResponse.json(
        { error: result.error, suggestion: result.suggestion, outOfCredits: result.outOfCredits },
        { status }
      );
    }
    return NextResponse.json({ maskUrl: result.maskUrl });
  } catch (e) {
    return NextResponse.json({ error: e.message || "Failed to select" }, { status: 500 });
  }
}

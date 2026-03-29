/**
 * Select Meta Pixel
 * POST /api/integrations/meta/select-pixel
 *
 * User picks a pixel from available_pixels, we share it to Blot's BM.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { selectAndShare } from "@/services/meta/pixelSelection";

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { pixelId } = await request.json();
    if (!pixelId) {
      return NextResponse.json({ error: "pixelId is required" }, { status: 400 });
    }

    // Find the user's active Meta integration
    const { data: integration, error: fetchError } = await supabase
      .from("user_integrations")
      .select("*")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .not("ad_account_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .single();

    if (fetchError || !integration) {
      return NextResponse.json({ error: "Meta integration not found" }, { status: 404 });
    }

    // Validate pixelId exists in available_pixels
    const available = integration.metadata?.available_pixels || [];
    const pixel = available.find((p) => p.id === pixelId);
    if (!pixel) {
      return NextResponse.json({ error: "Invalid pixel selection" }, { status: 400 });
    }

    const result = await selectAndShare(integration.access_token, pixel);

    // Update integration metadata
    const { error: updateError } = await supabase
      .from("user_integrations")
      .update({
        metadata: {
          ...integration.metadata,
          pixel_id: result.pixelId,
          pixel_name: result.pixelName,
          pixel_status: result.pixelStatus,
          pixel_shared: result.pixelShared,
          needs_pixel_selection: false,
        },
      })
      .eq("id", integration.id);

    if (updateError) {
      return NextResponse.json({ error: "Failed to save pixel selection" }, { status: 500 });
    }

    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    console.error("[Select Pixel] Unexpected error:", err);
    return NextResponse.json({ error: "Failed to select pixel" }, { status: 500 });
  }
}

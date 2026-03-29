/**
 * Refresh Meta Pixels
 * POST /api/integrations/meta/refresh-pixels
 *
 * Fetches available pixels for the connected ad account.
 * Used by the settings "Connect Pixel" flow.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { getPixelsForAdAccount, computePixelStatus } from "@/services/meta/pixel";

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Find the user's active Meta integration with an ad account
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

    const pixels = await getPixelsForAdAccount(integration.access_token, integration.ad_account_id);

    // Enrich each pixel with computed status
    const enriched = pixels.map((p) => ({
      ...p,
      status: computePixelStatus(p.last_fired_time),
    }));

    // Update metadata with fresh pixel list
    await supabase
      .from("user_integrations")
      .update({
        metadata: { ...integration.metadata, available_pixels: pixels },
      })
      .eq("id", integration.id);

    return NextResponse.json({ pixels: enriched });
  } catch (err) {
    console.error("[Refresh Pixels] Unexpected error:", err);
    return NextResponse.json({ error: "Failed to fetch pixels" }, { status: 500 });
  }
}

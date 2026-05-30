/**
 * Select Meta Pixel
 * POST /api/integrations/meta/select-pixel
 *
 * User picks a pixel (validated against live Meta API), we share it to Blot's BM.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { selectAndShare } from "@/services/meta/pixelSelection";
import { getPixelsForAdAccount } from "@/services/meta/pixel";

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

    // Fetch ALL of the user's Meta integration rows (one per granted ad
    // account). Previously this endpoint grabbed .limit(1) and only looked
    // for the pixel inside THAT row's ad account — failing validation for
    // any pixel belonging to a different ad account.
    const { data: integrations, error: fetchError } = await supabase
      .from("user_integrations")
      .select("id, access_token, ad_account_id, metadata")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .eq("is_active", true)
      .not("ad_account_id", "is", null);

    if (fetchError || !integrations?.length) {
      return NextResponse.json({ error: "Meta integration not found" }, { status: 404 });
    }

    // Probe each ad account for the pixel. First match wins — that's the
    // row we'll write the pixel metadata to, so the saved pixel lives on
    // the integration row whose ad account actually owns it.
    let owningIntegration = null;
    let pixel = null;
    for (const int of integrations) {
      try {
        const available = await getPixelsForAdAccount(int.access_token, int.ad_account_id);
        const match = available.find((p) => p.id === pixelId);
        if (match) {
          owningIntegration = int;
          pixel = match;
          break;
        }
      } catch (err) {
        console.warn("[Select Pixel] per-account probe failed:", int.ad_account_id, err?.message);
      }
    }

    if (!pixel || !owningIntegration) {
      return NextResponse.json({ error: "Invalid pixel selection" }, { status: 400 });
    }

    const result = await selectAndShare(owningIntegration.access_token, pixel);

    // Write pixel metadata to the row whose ad account owns this pixel.
    const { available_pixels, needs_pixel_selection, ...restMetadata } = owningIntegration.metadata || {};
    const { error: updateError } = await supabase
      .from("user_integrations")
      .update({
        metadata: {
          ...restMetadata,
          pixel_id: result.pixelId,
          pixel_name: result.pixelName,
          pixel_status: result.pixelStatus,
          pixel_shared: result.pixelShared,
        },
      })
      .eq("id", owningIntegration.id);

    if (updateError) {
      return NextResponse.json({ error: "Failed to save pixel selection" }, { status: 500 });
    }

    // Dev cleanup: the launch-checks pixel gate honors a metadata flag
    // (__test_force_pixel_missing) that forces the "missing" UI for testing.
    // Once the user actually picks a pixel they've resolved the scenario, so
    // strip the flag from every Meta row — keeps the test cycle clean
    // regardless of which row the launch-checks route happens to pick.
    // Gated on NODE_ENV so this is a no-op in production.
    if (process.env.NODE_ENV !== "production") {
      const { data: rows } = await supabase
        .from("user_integrations")
        .select("id, metadata")
        .eq("user_id", user.id)
        .eq("platform", "meta");
      await Promise.all(
        (rows || [])
          .filter((r) => r.metadata?.__test_force_pixel_missing)
          .map((r) => {
            const { __test_force_pixel_missing: _drop, ...rest } = r.metadata;
            return supabase
              .from("user_integrations")
              .update({ metadata: rest })
              .eq("id", r.id);
          }),
      );
    }

    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    console.error("[Select Pixel] Unexpected error:", err);
    return NextResponse.json({ error: "Failed to select pixel" }, { status: 500 });
  }
}

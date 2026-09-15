/**
 * Select Meta Pixel
 * POST /api/integrations/meta/select-pixel  { pixelId, planId?, adAccountId? }
 *
 * User picks a pixel (validated against live Meta API), we share it to Blot's BM.
 *
 * The pixel is saved on ONE account's row: the one named, else the plan's account,
 * else the owner's default. Saved on the default account, it is the default pixel.
 * The same resolution refresh-pixels listed from, so a pick can never land on an
 * account the picker did not show.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { savePixelSelection, resolvePixelAccountRow } from "@/services/meta/pixelSelection";
import { getPixelsForAdAccount } from "@/services/meta/pixel";
import { bustStrategistCacheForUser } from "@/lib/utils/strategistCache";

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { pixelId, planId = null, adAccountId = null } = await request.json();
    if (!pixelId) {
      return NextResponse.json({ error: "pixelId is required" }, { status: 400 });
    }

    const owningIntegration = await resolvePixelAccountRow({ supabase, userId: user.id, planId, adAccountId });
    if (!owningIntegration?.access_token) {
      return NextResponse.json({ error: "Meta integration not found" }, { status: 404 });
    }

    // Only a pixel Meta says is assigned to this account can be saved on it.
    const available = await getPixelsForAdAccount(owningIntegration.access_token, owningIntegration.ad_account_id);
    const pixel = available.find((p) => p.id === pixelId);
    if (!pixel) {
      return NextResponse.json({ error: "That pixel is not on this ad account" }, { status: 400 });
    }

    // Persist: share to Blot's BM, write metadata to the row whose ad account
    // owns this pixel, and (when the picker was opened from a plan's Review
    // page) pin the pixel into that plan — the approved plan is the contract
    // push executes.
    let result;
    try {
      result = await savePixelSelection({
        supabase, integration: owningIntegration, pixel, userId: user.id, planId,
      });
    } catch {
      return NextResponse.json({ error: "Failed to save pixel selection" }, { status: 500 });
    }

    // The strategist caches this account's pixel on each conversation for hours.
    bustStrategistCacheForUser(supabase, user.id, ["meta_account", "connections"]).catch(() => {});

    // Dev cleanup: the launch-checks pixel gate honors a metadata flag
    // (__test_force_pixel_missing) that forces the "missing" UI for testing.
    // Picking a pixel resolves that scenario, so strip the flag from every Meta
    // row. No-op in production.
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

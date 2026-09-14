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

    // Fetch ALL of the user's Meta integration rows (one per granted ad
    // account). ⚠️ Don't shortcut to .limit(1) — with multiple rows that's
    // non-deterministic, and the pixel list would flip between ad accounts on
    // each retry. Iterate every row, pull pixels per ad_account_id, merge.
    const { data: integrations, error: fetchError } = await supabase
      .from("user_integrations")
      .select("access_token, ad_account_id, metadata")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .eq("is_active", true)
      .not("ad_account_id", "is", null);

    if (fetchError || !integrations?.length) {
      return NextResponse.json({ error: "Meta integration not found" }, { status: 404 });
    }

    // Dev-only override: lets us exercise the empty-state UI (modal falls
    // through to the Events Manager link) without an empty Meta ad account.
    // Honored when any of the user's Meta rows carry the flag in metadata.
    // No-op in production builds.
    if (
      process.env.NODE_ENV !== "production"
      && integrations.some((i) => i.metadata?.__test_force_empty_pixel_list === true)
    ) {
      return NextResponse.json({ pixels: [] });
    }

    // Fetch pixels per ad account in parallel. Per-account failures are
    // logged but don't kill the whole response — better to show partial
    // pixels than an error.
    const results = await Promise.allSettled(
      integrations.map(async (int) => {
        const pixels = await getPixelsForAdAccount(int.access_token, int.ad_account_id);
        return pixels.map((p) => ({
          ...p,
          status: computePixelStatus(p.last_fired_time),
          // Tag each pixel with which ad account it belongs to. UI can show
          // this so users know why they're seeing a given pixel.
          ad_account_id: int.ad_account_id,
          ad_account_name: int.metadata?.ad_account_name || null,
        }));
      }),
    );

    // Merge + dedupe by pixel id. Same pixel can be shared across multiple
    // ad accounts in a Business Manager — take the first occurrence.
    const seen = new Set();
    const enriched = [];
    for (const r of results) {
      if (r.status !== "fulfilled") {
        console.warn("[Refresh Pixels] per-account fetch failed:", r.reason?.message);
        continue;
      }
      for (const p of r.value) {
        if (seen.has(p.id)) continue;
        seen.add(p.id);
        enriched.push(p);
      }
    }

    return NextResponse.json({ pixels: enriched });
  } catch (err) {
    console.error("[Refresh Pixels] Unexpected error:", err);
    return NextResponse.json({ error: "Failed to fetch pixels" }, { status: 500 });
  }
}

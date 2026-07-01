/**
 * Instagram Media
 * GET /api/integrations/instagram/media
 *
 * Reads the connected Instagram account's recent posts (with engagement) so the
 * Research panel can show which posts/reels are performing. Uses the stored
 * long-lived token + instagram_account_id from the user_integrations row.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

const META_API_BASE = "https://graph.facebook.com/v25.0";

export async function GET() {
  try {
    const { user, error, supabase } = await getAuthUser();
    if (error || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: integration } = await supabase
      .from("user_integrations")
      .select("access_token, metadata")
      .eq("user_id", user.id)
      .eq("platform", "instagram")
      .eq("is_active", true)
      .maybeSingle();

    if (!integration) {
      return NextResponse.json({ connected: false, media: [] });
    }

    const igId = integration.metadata?.instagram_account_id;
    const token = integration.access_token;
    if (!igId || !token) {
      console.warn("[Instagram Media] Missing igId or token", { hasIgId: !!igId, hasToken: !!token });
      return NextResponse.json({ connected: false, media: [] });
    }

    const url = new URL(`${META_API_BASE}/${igId}/media`);
    url.searchParams.set("access_token", token);
    url.searchParams.set(
      "fields",
      "id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count",
    );
    url.searchParams.set("limit", "30");

    const res = await fetch(url.toString());
    const data = await res.json();
    if (data.error) {
      console.error("[Instagram Media] Graph error:", JSON.stringify(data.error));
      return NextResponse.json({ connected: true, media: [], error: data.error.message });
    }

    const media = data.data || [];

    // Enrich video/reels with view counts via the insights edge. This needs
    // instagram_manage_insights — best-effort per item, skipped silently if the
    // permission isn't granted so the grid still renders without views.
    const videos = media.filter((m) => m.media_type === "VIDEO" || m.media_product_type === "REELS");
    await Promise.all(
      videos.map(async (m) => {
        try {
          const iurl = new URL(`${META_API_BASE}/${m.id}/insights`);
          iurl.searchParams.set("metric", "views");
          iurl.searchParams.set("access_token", token);
          const ires = await fetch(iurl.toString());
          const idata = await ires.json();
          const val = idata?.data?.find((d) => d.name === "views")?.values?.[0]?.value;
          if (typeof val === "number") m.views = val;
        } catch {
          /* insights unavailable — leave views unset */
        }
      }),
    );

    console.log("[Instagram Media] igId", igId, "→", media.length, "post(s)", videos.length, "video/reels");
    return NextResponse.json({ connected: true, media });
  } catch (err) {
    console.error("[Instagram Media] Error:", err);
    return NextResponse.json({ error: "Failed to load Instagram posts" }, { status: 500 });
  }
}

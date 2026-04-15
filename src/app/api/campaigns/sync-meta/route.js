/**
 * On-demand Meta campaign sync
 * POST /api/campaigns/sync-meta — imports Meta campaigns into DB with real names
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { syncMetaCampaignsToDb } from "@/services/meta/campaigns";

export async function POST() {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { data: integrations } = await supabase
      .from("user_integrations")
      .select("access_token, ad_account_id")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .eq("is_active", true)
      .not("ad_account_id", "is", null);

    if (!integrations?.length) {
      return NextResponse.json({ synced: [], count: 0 });
    }

    const allSynced = [];
    for (const int of integrations) {
      try {
        const synced = await syncMetaCampaignsToDb(supabase, user.id, int.access_token, int.ad_account_id);
        allSynced.push(...synced);
      } catch (err) {
        console.error(`[sync-meta] Failed for ${int.ad_account_id}:`, err.message);
      }
    }

    return NextResponse.json({ synced: allSynced, count: allSynced.length });
  } catch (err) {
    console.error("[sync-meta] Error:", err);
    return NextResponse.json({ error: "Failed to sync campaigns" }, { status: 500 });
  }
}

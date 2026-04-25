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

    const { data: integrations, error: intError } = await supabase
      .from("user_integrations")
      .select("access_token, ad_account_id")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .eq("is_active", true)
      .not("ad_account_id", "is", null);

    if (intError) {
      return NextResponse.json({ error: "Failed to fetch integrations", detail: intError.message }, { status: 500 });
    }

    if (!integrations?.length) {
      return NextResponse.json({ synced: [], count: 0, message: "No active Meta integrations found" });
    }

    const allSynced = [];
    const errors = [];
    const debug = [];
    for (const int of integrations) {
      debug.push({
        adAccountId: int.ad_account_id,
        hasToken: !!int.access_token,
        tokenLength: int.access_token?.length || 0,
      });
      try {
        const { imported } = await syncMetaCampaignsToDb(supabase, user.id, int.access_token, int.ad_account_id);
        allSynced.push(...imported);
      } catch (err) {
        console.error(`[sync-meta] Failed for ${int.ad_account_id}:`, err.message);
        errors.push({ adAccountId: int.ad_account_id, error: err.message });
      }
    }

    return NextResponse.json({
      synced: allSynced,
      count: allSynced.length,
      errors: errors.length > 0 ? errors : undefined,
      _debug: debug,
    });
  } catch (err) {
    console.error("[sync-meta] Error:", err);
    return NextResponse.json({ error: "Failed to sync campaigns", detail: err.message }, { status: 500 });
  }
}

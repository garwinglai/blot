/**
 * Get Connected Meta Ad Accounts
 * GET /api/integrations/meta/accounts
 *
 * Returns all Meta ad accounts connected by the current user
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function GET() {
  try {
    const { user, error: authError, supabase } = await getAuthUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Get all active Meta integrations for this user
    const { data: integrations, error: fetchError } = await supabase
      .from("user_integrations")
      .select("id, ad_account_id, metadata, connected_at")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .eq("is_active", true)
      .not("ad_account_id", "is", null)
      .order("connected_at", { ascending: true });

    if (fetchError) {
      console.error("[Meta Accounts] Fetch error:", fetchError);
      return NextResponse.json(
        { error: "Failed to fetch accounts" },
        { status: 500 }
      );
    }

    // Transform to a cleaner format
    const accounts = (integrations || []).map((int) => ({
      id: int.ad_account_id,
      integrationId: int.id,
      name: int.metadata?.ad_account_name || int.ad_account_id,
      currency: int.metadata?.ad_account_currency || "USD",
      status: int.metadata?.ad_account_status || 1,
      connectedAt: int.connected_at,
    }));

    return NextResponse.json({
      accounts,
      count: accounts.length,
    });
  } catch (err) {
    console.error("[Meta Accounts] Unexpected error:", err);
    return NextResponse.json(
      { error: "Failed to fetch Meta accounts" },
      { status: 500 }
    );
  }
}

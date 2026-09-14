/**
 * Meta Refresh Ad Accounts
 * POST /api/integrations/meta/refresh-accounts
 * 
 * Re-fetches ad accounts for users who set up their Meta Business account
 * after initially connecting
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createMetaClient, filterAccessibleAdAccounts, isTokenExpired } from "@/services/integrations";

export async function POST() {
  try {
    const { user, error, supabase } = await getAuthUser();
    
    if (error || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Get current integration
    const { data: integration, error: fetchError } = await supabase
      .from("user_integrations")
      .select("*")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .eq("is_active", true)
      .single();

    if (fetchError || !integration) {
      return NextResponse.json(
        { error: "Meta integration not found" },
        { status: 404 }
      );
    }

    if (!integration.access_token) {
      return NextResponse.json(
        { error: "No access token. Please reconnect Meta." },
        { status: 400 }
      );
    }

    // ⚠️ Not `new Date(token_expires_at) < new Date()`. A null expiry means the
    // token never expires, and `new Date(null)` is the epoch — so the naive
    // check told owners with a non-expiring token to reconnect a working
    // account. See services/integrations/tokenExpiry.
    if (isTokenExpired(integration.token_expires_at)) {
      return NextResponse.json(
        { error: "Token expired. Please reconnect Meta." },
        { status: 401 }
      );
    }

    // Fetch ad accounts + filter to ones our app has permission on. See
    // filterAccessibleAdAccounts — Meta's /me/adaccounts ignores per-account
    // OAuth grants, so we filter client-side on the `tasks` field.
    const metaClient = createMetaClient(integration.access_token);
    const adAccountsData = await metaClient.getAdAccounts();
    const adAccounts = filterAccessibleAdAccounts(adAccountsData.data || []);

    if (adAccounts.length === 0) {
      return NextResponse.json({
        success: false,
        setup_required: true,
        message: "No ad accounts found. Please create one in Meta Business Suite.",
      });
    }

    // Update integration with ad account
    const { error: updateError } = await supabase
      .from("user_integrations")
      .update({
        ad_account_id: adAccounts[0].id,
        metadata: {
          ...integration.metadata,
          setup_required: false,
          ad_accounts: adAccounts.map((a) => ({
            id: a.id,
            name: a.name,
            status: a.account_status,
            currency: a.currency,
          })),
        },
        last_synced_at: new Date().toISOString(),
      })
      .eq("id", integration.id);

    if (updateError) {
      console.error("[Meta Refresh] Failed to update:", updateError);
      return NextResponse.json(
        { error: "Failed to update integration" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      setup_required: false,
      ad_accounts: adAccounts.map((a) => ({
        id: a.id,
        name: a.name,
        status: a.account_status,
        currency: a.currency,
      })),
    });
  } catch (err) {
    console.error("[Meta Refresh] Error:", err);
    
    // Handle Meta API errors
    if (err.code === 190) {
      return NextResponse.json(
        { error: "Token expired. Please reconnect Meta." },
        { status: 401 }
      );
    }

    return NextResponse.json(
      { error: err.message || "Internal server error" },
      { status: 500 }
    );
  }
}

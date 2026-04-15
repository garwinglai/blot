/**
 * Select Multiple Meta Ad Accounts
 * POST /api/integrations/meta/select-accounts
 *
 * Creates separate integration rows for each selected ad account
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { syncMetaCampaignsToDb } from "@/services/meta/campaigns";

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { adAccountIds } = await request.json();

    if (!adAccountIds || !Array.isArray(adAccountIds) || adAccountIds.length === 0) {
      return NextResponse.json(
        { error: "At least one ad account must be selected" },
        { status: 400 }
      );
    }

    // Get the base integration (the one created during OAuth)
    const { data: baseIntegration, error: fetchError } = await supabase
      .from("user_integrations")
      .select("*")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .is("ad_account_id", null) // The base integration without an ad account selected
      .single();

    if (fetchError || !baseIntegration) {
      // Try to find any meta integration to get the token info
      const { data: anyIntegration, error: anyError } = await supabase
        .from("user_integrations")
        .select("*")
        .eq("user_id", user.id)
        .eq("platform", "meta")
        .order("created_at", { ascending: false })
        .limit(1)
        .single();

      if (anyError || !anyIntegration) {
        return NextResponse.json(
          { error: "Meta integration not found. Please reconnect." },
          { status: 404 }
        );
      }

      // Use the found integration as the base
      return await createAccountIntegrations(supabase, user, anyIntegration, adAccountIds);
    }

    return await createAccountIntegrations(supabase, user, baseIntegration, adAccountIds);
  } catch (err) {
    console.error("[Select Accounts] Unexpected error:", err);
    return NextResponse.json(
      { error: "Failed to select ad accounts" },
      { status: 500 }
    );
  }
}

async function createAccountIntegrations(supabase, user, baseIntegration, adAccountIds) {
  const availableAccounts = baseIntegration.metadata?.ad_accounts || [];

  // Validate all selected accounts exist in available accounts
  const selectedAccounts = adAccountIds
    .map((id) => availableAccounts.find((a) => a.id === id))
    .filter(Boolean);

  if (selectedAccounts.length !== adAccountIds.length) {
    return NextResponse.json(
      { error: "One or more invalid ad account selections" },
      { status: 400 }
    );
  }

  // Delete existing meta integrations for this user (we'll recreate them)
  const { error: deleteError } = await supabase
    .from("user_integrations")
    .delete()
    .eq("user_id", user.id)
    .eq("platform", "meta");

  if (deleteError) {
    console.error("[Select Accounts] Delete error:", deleteError);
    return NextResponse.json(
      { error: "Failed to update integrations" },
      { status: 500 }
    );
  }

  // Create a new integration row for each selected account (pixel selection happens in the UI)
  const integrations = selectedAccounts.map((account) => ({
    user_id: user.id,
    platform: "meta",
    platform_user_id: baseIntegration.platform_user_id,
    platform_username: baseIntegration.platform_username,
    access_token: baseIntegration.access_token,
    token_expires_at: baseIntegration.token_expires_at,
    scopes: baseIntegration.scopes,
    ad_account_id: account.id,
    is_active: true,
    connected_at: new Date().toISOString(),
    metadata: {
      setup_required: false,
      needs_account_selection: false,
      ad_account_name: account.name,
      ad_account_currency: account.currency,
      ad_account_status: account.status,
      all_available_accounts: availableAccounts,
    },
  }));

  const { data: insertedData, error: insertError } = await supabase
    .from("user_integrations")
    .insert(integrations)
    .select();

  if (insertError) {
    console.error("[Select Accounts] Insert error:", insertError);
    return NextResponse.json(
      { error: "Failed to save selections" },
      { status: 500 }
    );
  }

  // Fire-and-forget: sync Meta campaigns to DB for each new integration
  for (const int of insertedData) {
    syncMetaCampaignsToDb(supabase, user.id, int.access_token, int.ad_account_id).catch((err) =>
      console.warn("[Select Accounts] Campaign sync failed:", err.message)
    );
  }

  return NextResponse.json({
    success: true,
    count: insertedData.length,
    accounts: selectedAccounts.map((a) => ({
      id: a.id,
      name: a.name,
    })),
  });
}

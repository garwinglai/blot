/**
 * Meta OAuth Callback
 * GET /api/integrations/meta/callback
 * 
 * Handles the OAuth callback from Meta, exchanges code for tokens,
 * and stores the integration in the database
 */

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getAuthUser } from "@/lib/utils/withAuth";
import {
  exchangeCodeForToken,
  getLongLivedToken,
  createMetaClient,
} from "@/services/integrations";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const error = searchParams.get("error");
  const errorReason = searchParams.get("error_reason");

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL;

  try {
    // Handle OAuth errors (user denied, etc.)
    if (error) {
      console.error("[Meta Callback] OAuth error:", error, errorReason);
      return NextResponse.redirect(
        new URL(`/settings/oauth-callback?error=meta_denied&message=${errorReason || error}`, baseUrl)
      );
    }

    // Validate required params
    if (!code || !state) {
      return NextResponse.redirect(
        new URL("/settings/oauth-callback?error=meta_invalid_callback", baseUrl)
      );
    }

    // Validate CSRF state token
    const cookieStore = await cookies();
    const storedState = cookieStore.get("meta_oauth_state")?.value;

    if (!storedState || storedState !== state) {
      console.error("[Meta Callback] State mismatch");
      return NextResponse.redirect(
        new URL("/settings/oauth-callback?error=meta_state_mismatch", baseUrl)
      );
    }

    // Clear the state cookie
    cookieStore.delete("meta_oauth_state");

    // Get authenticated user
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.redirect(new URL("/settings/oauth-callback?error=unauthorized", baseUrl));
    }

    // Exchange code for short-lived token
    const shortLived = await exchangeCodeForToken(code, baseUrl);

    // Exchange for long-lived token (60 days)
    const longLived = await getLongLivedToken(shortLived.accessToken);

    // Get user info and ad accounts
    const metaClient = createMetaClient(longLived.accessToken);
    const [meData, adAccountsData] = await Promise.all([
      metaClient.getMe(),
      metaClient.getAdAccounts(),
    ]);

    console.log("meData: ", meData)
    console.log("adAccountsData: ", adAccountsData);


    const adAccounts = adAccountsData.data || [];
    const hasAdAccounts = adAccounts.length > 0;
    const hasSingleAccount = adAccounts.length === 1;

    // Calculate token expiration
    const expiresAt = new Date();
    expiresAt.setSeconds(expiresAt.getSeconds() + longLived.expiresIn);

    // Determine if setup is required:
    // - No ad accounts: need to create one
    // - Multiple ad accounts: need to select one
    // - Single ad account: auto-select it
    const needsAccountSelection = hasAdAccounts && !hasSingleAccount;
    const setupRequired = !hasAdAccounts || needsAccountSelection;

    // Preserve ad account selection from previous integration (for reconnects)
    const { data: previousInt } = await supabase
      .from("user_integrations")
      .select("ad_account_id, metadata")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .maybeSingle();

    const previousAdAccountId = previousInt?.ad_account_id;
    const previousMetadata = previousInt?.metadata || {};

    // Delete old integration — we'll carry over ad_account_id if it's still valid
    const { error: deleteError } = await supabase
      .from("user_integrations")
      .delete()
      .eq("user_id", user.id)
      .eq("platform", "meta");

    if (deleteError) {
      console.error("[Meta Callback] Failed to clear old integrations:", deleteError);
    }

    // If user previously selected an ad account and it still exists, carry it over
    const validPreviousAccount = previousAdAccountId && adAccounts.some((a) => a.id === previousAdAccountId);
    const resolvedAdAccountId = validPreviousAccount
      ? previousAdAccountId
      : hasSingleAccount ? adAccounts[0].id : null;

    const isReconnect = !!validPreviousAccount;
    const resolvedSetupRequired = resolvedAdAccountId ? false : setupRequired;
    const resolvedNeedsSelection = resolvedAdAccountId ? false : needsAccountSelection;

    // Build the integration record
    const integrationData = {
      user_id: user.id,
      platform: "meta",
      platform_user_id: meData.id,
      platform_username: meData.name,
      access_token: longLived.accessToken,
      token_expires_at: expiresAt.toISOString(),
      scopes: ["ads_management", "ads_read", "business_management"],
      ad_account_id: resolvedAdAccountId,
      is_active: true,
      connected_at: new Date().toISOString(),
      last_synced_at: new Date().toISOString(),
      metadata: {
        setup_required: resolvedSetupRequired,
        needs_account_selection: resolvedNeedsSelection,
        ad_accounts: adAccounts.map((a) => ({
          id: a.id,
          name: a.name,
          status: a.account_status,
          currency: a.currency,
        })),
        // Carry over pixel data from previous integration on reconnect
        ...(isReconnect && previousMetadata.pixel_id && {
          pixel_id: previousMetadata.pixel_id,
          pixel_name: previousMetadata.pixel_name,
          pixel_status: previousMetadata.pixel_status,
        }),
        // Store account details
        ...(resolvedAdAccountId && {
          ad_account_name: adAccounts.find((a) => a.id === resolvedAdAccountId)?.name,
          ad_account_currency: adAccounts.find((a) => a.id === resolvedAdAccountId)?.currency,
          ad_account_status: adAccounts.find((a) => a.id === resolvedAdAccountId)?.account_status,
        }),
      },
    };

    // Insert new integration record
    const { error: insertError } = await supabase
      .from("user_integrations")
      .insert(integrationData);

    if (insertError) {
      console.error("[Meta Callback] Failed to save integration:", insertError);
      return NextResponse.redirect(
        new URL("/settings/oauth-callback?error=meta_save_failed", baseUrl)
      );
    }

    // Redirect to oauth-callback page (works for both popup and redirect flows)
    let redirectUrl;
    if (isReconnect) {
      // Reconnect — ad account preserved, skip selection
      redirectUrl = "/settings/oauth-callback?integration=meta&status=connected";
    } else if (!hasAdAccounts) {
      redirectUrl = "/settings/oauth-callback?integration=meta&status=setup_required";
    } else if (resolvedNeedsSelection) {
      redirectUrl = "/settings/oauth-callback?integration=meta&status=select_account";
    } else {
      redirectUrl = "/settings/oauth-callback?integration=meta&status=connected";
    }

    return NextResponse.redirect(new URL(redirectUrl, baseUrl));
  } catch (err) {
    console.error("[Meta Callback] Unexpected error:", err);
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL;
    return NextResponse.redirect(
      new URL(`/settings/oauth-callback?error=meta_callback_failed&message=${encodeURIComponent(err.message)}`, baseUrl)
    );
  }
}

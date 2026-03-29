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
import { detectAndSharePixel } from "@/services/meta/pixelSelection";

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

    // Detect pixels and attempt sharing for single-account users
    let pixelData = {};
    if (hasSingleAccount) {
      pixelData = await detectAndSharePixel(longLived.accessToken, adAccounts[0].id);
    }

    // First, delete any existing Meta integrations for this user
    // This handles reconnection cleanly - user will re-select their accounts
    const { error: deleteError } = await supabase
      .from("user_integrations")
      .delete()
      .eq("user_id", user.id)
      .eq("platform", "meta");

    if (deleteError) {
      console.error("[Meta Callback] Failed to clear old integrations:", deleteError);
      // Continue anyway - insert might still work
    }

    // Build the integration record
    const integrationData = {
      user_id: user.id,
      platform: "meta",
      platform_user_id: meData.id,
      platform_username: meData.name,
      access_token: longLived.accessToken,
      token_expires_at: expiresAt.toISOString(),
      scopes: ["ads_management", "ads_read", "business_management"],
      // Only auto-select if there's exactly one account
      ad_account_id: hasSingleAccount ? adAccounts[0].id : null,
      is_active: true,
      connected_at: new Date().toISOString(),
      last_synced_at: new Date().toISOString(),
      metadata: {
        setup_required: setupRequired,
        needs_account_selection: needsAccountSelection,
        ad_accounts: adAccounts.map((a) => ({
          id: a.id,
          name: a.name,
          status: a.account_status,
          currency: a.currency,
        })),
        // Store account name and pixel data if single account
        ...(hasSingleAccount && {
          ad_account_name: adAccounts[0].name,
          ad_account_currency: adAccounts[0].currency,
          ad_account_status: adAccounts[0].account_status,
          pixel_status: pixelData.pixelStatus || null,
          pixel_id: pixelData.pixelId || null,
          pixel_name: pixelData.pixelName || null,
          pixel_shared: pixelData.pixelShared || false,
          needs_pixel_selection: pixelData.needsPixelSelection || false,
          available_pixels: pixelData.availablePixels || [],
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
    if (!hasAdAccounts) {
      // No ad accounts - need to create one
      redirectUrl = "/settings/oauth-callback?integration=meta&status=setup_required";
    } else if (needsAccountSelection) {
      // Multiple accounts - need to select one
      redirectUrl = "/settings/oauth-callback?integration=meta&status=select_account";
    } else {
      // Single account - auto-selected, fully connected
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

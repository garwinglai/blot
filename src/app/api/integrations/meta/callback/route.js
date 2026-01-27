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

    const adAccounts = adAccountsData.data || [];
    const hasAdAccounts = adAccounts.length > 0;

    // Calculate token expiration
    const expiresAt = new Date();
    expiresAt.setSeconds(expiresAt.getSeconds() + longLived.expiresIn);

    // Upsert integration record
    const integrationData = {
      user_id: user.id,
      platform: "meta",
      platform_user_id: meData.id,
      platform_username: meData.name,
      access_token: longLived.accessToken,
      token_expires_at: expiresAt.toISOString(),
      scopes: ["ads_management", "ads_read", "business_management"],
      ad_account_id: hasAdAccounts ? adAccounts[0].id : null,
      is_active: true,
      connected_at: new Date().toISOString(),
      metadata: {
        setup_required: !hasAdAccounts,
        ad_accounts: adAccounts.map((a) => ({
          id: a.id,
          name: a.name,
          status: a.account_status,
          currency: a.currency,
        })),
      },
    };

    const { error: upsertError } = await supabase
      .from("user_integrations")
      .upsert(integrationData, {
        onConflict: "user_id,platform",
      });

    if (upsertError) {
      console.error("[Meta Callback] Failed to save integration:", upsertError);
      return NextResponse.redirect(
        new URL("/settings/oauth-callback?error=meta_save_failed", baseUrl)
      );
    }

    // Redirect to oauth-callback page (works for both popup and redirect flows)
    const redirectUrl = hasAdAccounts
      ? "/settings/oauth-callback?integration=meta&status=connected"
      : "/settings/oauth-callback?integration=meta&status=setup_required";

    return NextResponse.redirect(new URL(redirectUrl, baseUrl));
  } catch (err) {
    console.error("[Meta Callback] Unexpected error:", err);
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL;
    return NextResponse.redirect(
      new URL(`/settings/oauth-callback?error=meta_callback_failed&message=${encodeURIComponent(err.message)}`, baseUrl)
    );
  }
}

/**
 * Instagram OAuth Callback
 * GET /api/integrations/instagram/callback
 *
 * Exchanges the code for a long-lived token, resolves the Instagram business
 * account(s) linked to the user's Facebook Pages, and stores the integration.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import {
  exchangeInstagramCode,
  getLongLivedInstagramToken,
  fetchInstagramAccounts,
  decodeInstagramState,
} from "@/services/integrations";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const error = searchParams.get("error");
  const errorReason = searchParams.get("error_reason");
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL;

  try {
    if (error) {
      console.error("[Instagram Callback] OAuth error:", error, errorReason);
      return NextResponse.redirect(
        new URL(`/settings/oauth-callback?error=instagram_denied&message=${errorReason || error}`, baseUrl)
      );
    }

    if (!code || !state) {
      return NextResponse.redirect(
        new URL("/settings/oauth-callback?error=instagram_invalid_callback", baseUrl)
      );
    }

    // Verify the signed state and recover the user ID (no cookie dependency).
    const decoded = decodeInstagramState(state);
    if (!decoded) {
      console.error("[Instagram Callback] Invalid or expired state parameter");
      return NextResponse.redirect(
        new URL("/settings/oauth-callback?error=instagram_state_mismatch", baseUrl)
      );
    }
    const userId = decoded.userId;
    const supabase = createAdminClient();

    // Exchange code → short-lived → long-lived (60-day) token.
    const shortLived = await exchangeInstagramCode(code, baseUrl);
    const longLived = await getLongLivedInstagramToken(shortLived.accessToken);

    // Resolve Instagram business accounts via the user's Facebook Pages.
    const { accounts, pageCount } = await fetchInstagramAccounts(longLived.accessToken);

    // No Instagram business account linked to any Page → don't create a row.
    // Distinguish the two root causes so the user knows exactly what to fix:
    //   pageCount === 0 → no Page was granted on Facebook's consent screen
    //   pageCount  >  0 → Page(s) granted, but none has a linked IG account
    if (accounts.length === 0) {
      const reason =
        pageCount === 0
          ? "We didn't get access to any Facebook Page. When you reconnect, make sure to select the Facebook Page your Instagram account is linked to on Facebook's permission screen."
          : "We found your Facebook Page, but no Instagram business account is linked to it. Open your Facebook Page settings, link your Instagram account there, then reconnect.";
      return NextResponse.redirect(
        new URL(
          "/settings/oauth-callback?integration=instagram&error=instagram_no_account&message=" +
            encodeURIComponent(reason),
          baseUrl
        )
      );
    }

    // Connect the first account as primary; keep the rest in metadata so we can
    // offer an account switcher later without re-running OAuth.
    const primary = accounts[0];

    // Meta omits expires_in for non-expiring token types — guard against it so
    // we don't build an Invalid Date (which throws on toISOString()).
    const expiresInSec = Number(longLived.expiresIn);
    const expiresAt =
      Number.isFinite(expiresInSec) && expiresInSec > 0
        ? new Date(Date.now() + expiresInSec * 1000)
        : null;

    // A fresh grant fully replaces any prior Instagram rows for this user.
    await supabase.from("user_integrations").delete().eq("user_id", userId).eq("platform", "instagram");

    const { error: insertError } = await supabase.from("user_integrations").insert({
      user_id: userId,
      platform: "instagram",
      platform_user_id: primary.instagram_account_id,
      platform_username: primary.username ? `@${primary.username}` : primary.name || "Instagram account",
      access_token: longLived.accessToken,
      token_expires_at: expiresAt ? expiresAt.toISOString() : null,
      scopes: ["instagram_basic", "instagram_manage_insights", "pages_show_list", "pages_read_engagement", "business_management"],
      is_active: true,
      connected_at: new Date().toISOString(),
      last_synced_at: new Date().toISOString(),
      metadata: {
        instagram_account_id: primary.instagram_account_id,
        instagram_username: primary.username,
        page_id: primary.page_id,
        page_name: primary.page_name,
        profile_picture_url: primary.profile_picture_url,
        followers_count: primary.followers_count,
        media_count: primary.media_count,
        all_accounts: accounts,
      },
    });

    if (insertError) {
      console.error("[Instagram Callback] Save failed:", insertError);
      return NextResponse.redirect(
        new URL("/settings/oauth-callback?error=instagram_save_failed", baseUrl)
      );
    }

    return NextResponse.redirect(
      new URL("/settings/oauth-callback?integration=instagram&status=connected", baseUrl)
    );
  } catch (err) {
    console.error("[Instagram Callback] Unexpected error:", err);
    return NextResponse.redirect(
      new URL(`/settings/oauth-callback?error=instagram_callback_failed&message=${encodeURIComponent(err.message)}`, baseUrl)
    );
  }
}

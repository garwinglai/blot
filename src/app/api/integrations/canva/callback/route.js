/**
 * Canva OAuth Callback
 * GET /api/integrations/canva/callback
 *
 * Exchanges code for tokens, fetches user info, stores integration
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { exchangeCanvaCode, decodeOAuthState } from "@/services/integrations";

const CANVA_API = "https://api.canva.com/rest/v1";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const error = searchParams.get("error");
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL;

  try {
    if (error) {
      return NextResponse.redirect(
        new URL(`/settings/oauth-callback?error=canva_denied&message=${encodeURIComponent(error)}`, baseUrl)
      );
    }

    if (!code || !state) {
      return NextResponse.redirect(
        new URL("/settings/oauth-callback?error=canva_invalid_callback", baseUrl)
      );
    }

    // Decode signed state to get PKCE verifier and user ID
    const decoded = decodeOAuthState(state);
    if (!decoded) {
      console.error("[Canva Callback] Invalid or expired state parameter");
      return NextResponse.redirect(
        new URL("/settings/oauth-callback?error=canva_state_mismatch", baseUrl)
      );
    }

    // User ID is verified via HMAC-signed state (no cookie-based auth needed,
    // since callback domain 127.0.0.1 differs from app domain localhost in dev)
    const userId = decoded.userId;
    const supabase = createAdminClient();

    // Exchange code for tokens
    const tokens = await exchangeCanvaCode(code, decoded.codeVerifier);

    // Fetch user info from Canva
    const headers = { Authorization: `Bearer ${tokens.accessToken}` };
    const [meRes, profileRes] = await Promise.all([
      fetch(`${CANVA_API}/users/me`, { headers }),
      fetch(`${CANVA_API}/users/me/profile`, { headers }),
    ]);
    if (!meRes.ok || !profileRes.ok) {
      throw new Error("Failed to fetch Canva user info");
    }
    const meData = await meRes.json();
    const profileData = await profileRes.json();

    const canvaUserId = meData.team_user?.user_id;
    const canvaTeamId = meData.team_user?.team_id;
    const displayName = profileData.profile?.display_name || "Canva User";

    if (!canvaUserId) {
      console.error("[Canva Callback] Missing user_id from Canva API:", JSON.stringify(meData));
      return NextResponse.redirect(
        new URL("/settings/oauth-callback?error=canva_callback_failed&message=Missing+user+info", baseUrl)
      );
    }

    const expiresAt = new Date();
    expiresAt.setSeconds(expiresAt.getSeconds() + tokens.expiresIn);

    // Clear existing and insert new
    await supabase.from("user_integrations").delete().eq("user_id", userId).eq("platform", "canva");

    const { error: insertError } = await supabase.from("user_integrations").insert({
      user_id: userId,
      platform: "canva",
      platform_user_id: canvaUserId,
      platform_username: displayName,
      access_token: tokens.accessToken,
      refresh_token: tokens.refreshToken,
      token_expires_at: expiresAt.toISOString(),
      scopes: tokens.scope ? tokens.scope.split(" ") : [],
      is_active: true,
      connected_at: new Date().toISOString(),
      last_synced_at: new Date().toISOString(),
      metadata: { team_id: canvaTeamId },
    });

    if (insertError) {
      console.error("[Canva Callback] Save failed:", insertError);
      return NextResponse.redirect(
        new URL("/settings/oauth-callback?error=canva_save_failed", baseUrl)
      );
    }

    return NextResponse.redirect(
      new URL("/settings/oauth-callback?integration=canva&status=connected", baseUrl)
    );
  } catch (err) {
    console.error("[Canva Callback] Error:", err);
    return NextResponse.redirect(
      new URL(`/settings/oauth-callback?error=canva_callback_failed&message=${encodeURIComponent(err.message)}`, baseUrl)
    );
  }
}

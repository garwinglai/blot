/**
 * Canva OAuth Connect
 * GET /api/integrations/canva/connect
 *
 * Initiates OAuth 2.0 + PKCE flow. Uses signed state parameter instead of
 * cookies to carry the PKCE verifier (avoids localhost vs 127.0.0.1 mismatch).
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { generatePKCE, buildCanvaAuthUrl, encodeOAuthState } from "@/services/integrations";

export async function GET() {
  try {
    const { user, error } = await getAuthUser();
    if (error || !user) {
      return NextResponse.redirect(new URL("/login", process.env.NEXT_PUBLIC_APP_URL));
    }

    const { codeVerifier, codeChallenge } = generatePKCE();
    const signedState = encodeOAuthState(codeVerifier, user.id);
    const authUrl = buildCanvaAuthUrl(signedState, codeChallenge);

    return NextResponse.redirect(authUrl);
  } catch (err) {
    console.error("[Canva Connect] Error:", err);
    return NextResponse.redirect(
      new URL("/settings?error=canva_connect_failed", process.env.NEXT_PUBLIC_APP_URL)
    );
  }
}

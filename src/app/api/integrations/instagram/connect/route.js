/**
 * Instagram OAuth Connect
 * GET /api/integrations/instagram/connect
 *
 * Initiates Facebook Login for Instagram. Carries the user ID in an HMAC-signed
 * state param (no cookie) and redirects the popup to Facebook's OAuth dialog.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { buildInstagramAuthUrl, encodeInstagramState } from "@/services/integrations";

export async function GET() {
  try {
    const { user, error } = await getAuthUser();
    if (error || !user) {
      return NextResponse.redirect(new URL("/login", process.env.NEXT_PUBLIC_APP_URL));
    }

    const state = encodeInstagramState(user.id);
    const authUrl = buildInstagramAuthUrl(state);
    return NextResponse.redirect(authUrl);
  } catch (err) {
    console.error("[Instagram Connect] Error:", err);
    return NextResponse.redirect(
      new URL("/settings?error=instagram_connect_failed", process.env.NEXT_PUBLIC_APP_URL)
    );
  }
}

/**
 * Meta OAuth Connect
 * GET /api/integrations/meta/connect
 * 
 * Initiates the OAuth flow by redirecting to Meta's authorization page
 */

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getAuthUser } from "@/lib/utils/withAuth";
import { buildAuthUrl } from "@/services/integrations";

export async function GET() {
  try {
    // Verify user is authenticated
    const { user, error } = await getAuthUser();
    if (error || !user) {
      return NextResponse.redirect(new URL("/login", process.env.NEXT_PUBLIC_APP_URL));
    }

    // Generate CSRF state token
    const state = crypto.randomUUID();

    // Store state in cookie for validation in callback
    const cookieStore = await cookies();
    cookieStore.set("meta_oauth_state", state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 10, // 10 minutes
      path: "/",
    });

    // Build and redirect to Meta OAuth URL
    const authUrl = buildAuthUrl(state);
    
    return NextResponse.redirect(authUrl);
  } catch (err) {
    console.error("[Meta Connect] Error:", err);
    return NextResponse.redirect(
      new URL("/settings?error=meta_connect_failed", process.env.NEXT_PUBLIC_APP_URL)
    );
  }
}

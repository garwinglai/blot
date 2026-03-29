/**
 * Meta OAuth Connect
 * POST /api/integrations/meta/connect
 *
 * Returns the OAuth URL + sets CSRF cookie.
 * Client opens the URL in a popup for seamless auth.
 */

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getAuthUser } from "@/lib/utils/withAuth";
import { buildAuthUrl } from "@/services/integrations";

export async function POST() {
  try {
    const { user, error } = await getAuthUser();
    if (error || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Generate CSRF state token
    const state = crypto.randomUUID();

    // Store state in cookie for validation in callback
    const cookieStore = await cookies();
    cookieStore.set("meta_oauth_state", state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 10,
      path: "/",
    });

    const authUrl = buildAuthUrl(state);
    return NextResponse.json({ authUrl });
  } catch (err) {
    console.error("[Meta Connect] Error:", err);
    return NextResponse.json({ error: "Failed to initiate connection" }, { status: 500 });
  }
}

// Keep GET for backwards compatibility (direct browser navigation)
export async function GET() {
  try {
    const { user, error } = await getAuthUser();
    if (error || !user) {
      return NextResponse.redirect(new URL("/login", process.env.NEXT_PUBLIC_APP_URL));
    }

    const state = crypto.randomUUID();
    const cookieStore = await cookies();
    cookieStore.set("meta_oauth_state", state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 10,
      path: "/",
    });

    const authUrl = buildAuthUrl(state);
    return NextResponse.redirect(authUrl);
  } catch (err) {
    console.error("[Meta Connect] Error:", err);
    return NextResponse.redirect(
      new URL("/settings?error=meta_connect_failed", process.env.NEXT_PUBLIC_APP_URL)
    );
  }
}

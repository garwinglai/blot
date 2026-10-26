/**
 * GET /auth/dev-login?token_hash=… — sign this browser into a test account on the LOCAL dev server.
 *
 * A magic link's action_link signs in through the URL hash, which the server never sees, so the
 * app's cookie session never starts and the visit lands signed out. This redeems the token on the
 * server instead (the same verifyOtp impersonationSession.js uses) and writes the session cookies.
 * Mint the token with `node scripts/dogfood-magic-link.mjs <email> https://localhost:3000/home`.
 *
 * ⚠️ Dev only: a 404 in production, where signing in goes through /auth/callback.
 */
import { NextResponse } from "next/server";
import { createRouteClient } from "@/services/database/route";

export async function GET(request) {
  if (process.env.NODE_ENV === "production") return new NextResponse(null, { status: 404 });

  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const response = NextResponse.redirect(new URL("/home", origin));
  if (!tokenHash) return NextResponse.json({ error: "No token_hash." }, { status: 400 });

  const supabase = createRouteClient(request, response);
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "magiclink" });
  if (error) return NextResponse.json({ error: error.message }, { status: 401 });
  return response;
}

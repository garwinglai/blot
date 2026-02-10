import { createServerClient } from "@/services";
import { NextResponse } from "next/server";

// Early testers allowed to access the platform
// Keep in sync with src/middleware.js
const ALLOWED_EMAILS = ["owen@blot.dev", "garwing@blot.dev", "ianbishop360@gmail.com", "yc-demo@blot.dev", "team@blot.dev"];

export async function GET(request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      // Get the user's email to check if they're allowed
      const {
        data: { user },
      } = await supabase.auth.getUser();

      // Check if user is in the allowed list
      if (!user?.email || !ALLOWED_EMAILS.includes(user.email.toLowerCase())) {
        // Sign them out and redirect with error
        await supabase.auth.signOut();
        return NextResponse.redirect(
          `${origin}/?error=not_early_tester`
        );
      }

      // Check for forwarded host (production behind proxy)
      const forwardedHost = request.headers.get("x-forwarded-host");
      const isLocalEnv = process.env.NODE_ENV === "development";

      let redirectUrl;
      if (isLocalEnv) {
        redirectUrl = `${origin}/home`;
      } else if (forwardedHost) {
        redirectUrl = `https://${forwardedHost}/home`;
      } else {
        redirectUrl = `${origin}/home`;
      }

      return NextResponse.redirect(redirectUrl);
    }
  }

  // Auth failed - redirect to landing with error
  return NextResponse.redirect(`${origin}/?error=auth_failed`);
}

import { createServerClient } from "@/services";
import { NextResponse } from "next/server";

// Only @blot.dev team members can sign in
// Keep in sync with src/middleware.js
const ALLOWED_DOMAIN = "@blot.dev";

function isAllowedEmail(email) {
  return email?.toLowerCase().endsWith(ALLOWED_DOMAIN);
}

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

      // Check if user has @blot.dev email
      if (!user?.email || !isAllowedEmail(user.email)) {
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

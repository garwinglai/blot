import { createServerClient } from "@/services";
import { NextResponse } from "next/server";
import { safeRedirect } from "@/lib/utils/safeRedirect";
import { grantSignupCredits, attributeReferral } from "@/lib/billing/credits";

export async function GET(request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      // First-touch credit grant (idempotent — only the first time per user).
      // Waitlist members get flagged for the early-bird bonus. Never blocks auth.
      let isNewUser = false;
      try {
        isNewUser = await grantSignupCredits(user.id, user.email);
      } catch (err) {
        console.error("[auth/callback] signup credit grant failed:", err?.message);
      }

      // Attribute a referral on first signup only (the ?ref= link sets this cookie).
      // Both sides are rewarded later, when this user subscribes to a paid plan.
      if (isNewUser) {
        const ref = request.cookies.get("blot_ref")?.value;
        if (ref) {
          try {
            await attributeReferral({ referrerId: ref, referredUserId: user.id });
          } catch (err) {
            console.error("[auth/callback] referral attribution failed:", err?.message);
          }
        }
      }

      // An explicit, validated `next` (e.g. from the admin login) wins over the
      // default onboarding routing — navigation intent is independent of identity.
      const next = searchParams.get("next");
      let destination;
      if (next) {
        destination = safeRedirect(next, "/home");
      } else {
        // Check onboarding status
        const { data: profile } = await supabase
          .from("user_profiles")
          .select("onboarding_completed")
          .eq("user_id", user.id)
          .single();

        destination = profile?.onboarding_completed ? "/home" : "/onboarding";
        /**
         * ⚠️ THE ONE MOMENT AN ACCOUNT ACTUALLY EXISTS, MARKED SO A PIXEL CAN SEE IT.
         *
         * Meta's Event Setup Tool can fire an event on a URL but cannot read our
         * database, and every button upstream of here is a CLICK: "Try Free"
         * opens a form, "Continue with Google" opens Google's consent screen, and
         * either can be abandoned. Tracking those teaches Meta to find people who
         * tap buttons and leave. `/onboarding` alone is not enough either — a
         * returning user who quit onboarding lands there again and would
         * re-register as a new signup.
         *
         * `isNewUser` comes from grantSignupCredits, which is idempotent per user,
         * so this parameter appears exactly once in an account's lifetime.
         *
         * ⚠️ THIS IS THE TARGET FOR A META EVENTS MANAGER URL RULE, AND IT EXISTS
         * ONLY FOR THAT. A URL-based conversion is only trustworthy when the page
         * is reachable ONLY AFTER the action completes, which is exactly what the
         * isNewUser guard buys: bare `/onboarding` fails that test because a
         * returning user who quit onboarding lands there again and would count as
         * a fresh signup. Do not drop the parameter, and do not strip it client
         * side — the rule fires on the page load that carries it.
         *
         * Deliberately set up in Events Manager rather than with fbq() here: Blot
         * has no access to a customer's code and tells them to do it the no-code
         * way, so we run the same path our users run.
         */
        if (isNewUser && destination === "/onboarding") destination = "/onboarding?signup=1";
      }

      // Check for forwarded host (production behind proxy)
      const forwardedHost = request.headers.get("x-forwarded-host");
      const isLocalEnv = process.env.NODE_ENV === "development";

      let redirectUrl;
      if (isLocalEnv) {
        redirectUrl = `${origin}${destination}`;
      } else if (forwardedHost) {
        redirectUrl = `https://${forwardedHost}${destination}`;
      } else {
        redirectUrl = `${origin}${destination}`;
      }

      const response = NextResponse.redirect(redirectUrl);
      response.cookies.delete("blot_ref");
      return response;
    }
  }

  // Pass through specific error codes (e.g. expired email link)
  const errorCode = searchParams.get("error_code");
  if (errorCode === "otp_expired") {
    return NextResponse.redirect(`${origin}/?error=otp_expired`);
  }

  // Auth failed - redirect to landing with error
  return NextResponse.redirect(`${origin}/?error=auth_failed`);
}

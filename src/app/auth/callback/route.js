import { createServerClient } from "@/services";
import { NextResponse } from "next/server";
import { safeRedirect } from "@/lib/utils/safeRedirect";
import { grantSignupCredits, attributeReferral } from "@/lib/billing/credits";
import { ATTRIBUTION_COOKIE, parseAttribution } from "@/lib/utils/attribution";
import { sendAdminPush } from "@/services/push/sendAdminPush";
import { LEAD_COOKIE, clearLeadCookie } from "@/lib/onboarding/leadToken";
import { claimLeadForUser } from "@/services/onboarding/claimLead";

/**
 * ⚠️ RAISED BECAUSE THIS ROUTE NOW CLAIMS A LEAD, which downloads a logo and two
 * page screenshots and writes a brand kit. Measured at a few seconds, but it is
 * real work on the redirect out of signup and the default ceiling was set when
 * this route only granted credits. It is the right trade: those few seconds buy
 * a correct destination, and the alternative — claiming afterwards — is what put
 * finished accounts back into onboarding.
 */
export const maxDuration = 120;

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

        /**
         * Tell the team a real person just signed up, on their phone.
         *
         * ⚠️ AWAITED ON PURPOSE. Vercel freezes the function the instant the
         * redirect below is returned, so a detached promise here would be killed
         * mid-request and the notification would silently never arrive. The
         * sender carries its own 4s socket timeout and swallows every error, so
         * the worst case is a signup that takes 4s longer, never a signup that
         * fails. Same reasoning as the attribution stamp: losing the alert is
         * survivable, breaking the redirect into onboarding is not.
         */
        try {
          await sendAdminPush({
            title: "New signup",
            body: user.email || "Someone just created an account.",
            url: "/admin/users",
            // Per-user tag so two signups in the same minute both show up
            // instead of the second replacing the first in the tray.
            tag: `signup-${user.id}`,
          });
        } catch (err) {
          console.error("[auth/callback] admin push failed:", err?.message);
        }
      }

      /**
       * ⚠️ THE CLAIM RUNS HERE, ABOVE THE DESTINATION DECISION, AND THE ORDER IS
       * THE ENTIRE REASON IT MOVED. This callback routes on
       * `onboarding_completed`, and the claim is what SETS it — someone who just
       * spent twenty minutes on /start answering the website, the business
       * confirmation, the survey and the industry has finished onboarding, they
       * just finished it before the account existed. Claiming afterwards (which
       * is what ClaimLead in the platform layout does) lands after the decision
       * has already been made, so they were being sent to /onboarding and asked
       * to do all of it a second time.
       *
       * ⚠️ IT NEVER BLOCKS THE LOGIN. claimLeadForUser swallows its own failures
       * and this catches whatever escapes; the worst case is the slower path we
       * had before, where ClaimLead picks it up on the next page load.
       */
      const leadToken = request.cookies.get(LEAD_COOKIE)?.value;
      let claimedLead = false;
      if (leadToken) {
        try {
          const result = await claimLeadForUser({ supabase, user, token: leadToken });
          claimedLead = Boolean(result?.claimed);
        } catch (err) {
          console.error("[auth/callback] lead claim failed:", err?.message);
        }
      }

      // An explicit, validated `next` (e.g. from the admin login) wins over the
      // default onboarding routing — navigation intent is independent of identity.
      const next = searchParams.get("next");
      let destination;
      let clearAttribution = false;
      if (next) {
        destination = safeRedirect(next, "/home");
      } else {
        // Check onboarding status
        const { data: profile } = await supabase
          .from("user_profiles")
          .select("onboarding_completed")
          .eq("user_id", user.id)
          .single();

        /**
         * ⚠️ A CLAIMED LEAD GOES STRAIGHT TO THE WELCOME, NOT THROUGH ONBOARDING.
         * claimLeadForUser has just written onboarding_completed, but this
         * profile row was read from the same request that wrote it and Postgres
         * read-your-writes is not something to bet a redirect on — so the flag
         * from the claim is checked alongside it rather than instead of it.
         *
         * `?welcome=1` is what raises the first-run screen. The old flow set a
         * sessionStorage key on the last step of OnboardingFlow, which this path
         * never touches; a URL parameter survives the redirect that
         * sessionStorage set on the server could not.
         */
        destination = profile?.onboarding_completed ? "/home" : "/onboarding";
        if (claimedLead) destination = "/home?welcome=1";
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
        /**
         * ⚠️ THE SAME CONVERSION EVENT, ON THE PAGE THIS PATH ACTUALLY LANDS ON.
         * The Events Manager rule above matches `/onboarding?signup=1`, and a
         * claimed lead never sees that URL — without this line every account
         * created through /start would be invisible to Meta, which is most of
         * them now. Add a second URL rule for `/home?signup=1`.
         *
         * It carries the same guarantee as the original: `isNewUser` comes from
         * the idempotent credit grant, so it appears exactly once per account.
         */
        if (isNewUser && claimedLead) destination = "/home?welcome=1&signup=1";

        /**
         * Stamp the account with where this person actually came from.
         *
         * ⚠️ WRITTEN ONCE, ON THE NEW-ACCOUNT TURN, AND NEVER AGAIN. It answers
         * "which ad introduced this user", which is a fact about the signup, not
         * about their latest session — overwriting it later would quietly
         * re-attribute every existing customer to whatever they last clicked.
         *
         * Best effort by design: a failure here must never cost someone their
         * signup. Losing one row of analytics is survivable; a redirect that
         * throws on the way into onboarding is not.
         */
        if (isNewUser) {
          try {
            const attribution = parseAttribution(request.cookies.get(ATTRIBUTION_COOKIE)?.value);
            if (attribution) {
              await supabase.from("user_profiles").update({ attribution }).eq("user_id", user.id);
              clearAttribution = true;
            }
          } catch (err) {
            console.warn("[auth/callback] attribution stamp failed:", err.message);
          }
        }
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
      // The lead has an owner now. Leaving the cookie would hand the next person
      // on a shared browser a claimed row to try to claim again.
      if (leadToken) clearLeadCookie(response);
      // Spent: it belongs to the account row now. Leaving it would re-stamp a
      // second account created later in the same browser with the first one's ad.
      if (clearAttribution) response.cookies.delete(ATTRIBUTION_COOKIE);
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

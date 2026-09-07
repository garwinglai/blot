import { createServerClient } from "@/services";
import { NextResponse, after } from "next/server";
import { safeRedirect } from "@/lib/utils/safeRedirect";
import { grantSignupCredits, attributeReferral } from "@/lib/billing/credits";
import { ATTRIBUTION_COOKIE, parseAttribution } from "@/lib/utils/attribution";
import { sendAdminPush } from "@/services/push/sendAdminPush";
import { LEAD_COOKIE, clearLeadCookie } from "@/lib/onboarding/leadToken";
import { claimLeadForUser } from "@/services/onboarding/claimLead";
import { rejectNewOAuthLogin } from "@/lib/auth/rejectNewOAuthLogin";
import { sendConversion } from "@/services/meta/conversionsApi";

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

      /**
       * ⚠️ THIS RUNS BEFORE ANYTHING IS PROVISIONED, AND THAT ORDERING IS THE
       * WHOLE TRICK. `?mode=login` means the person came from the log-in modal,
       * where "Continue with Google" is a promise that no account is being
       * created. Google cannot keep that promise on its own — OAuth signs up
       * whoever is not already there — so we keep it here, above the credit
       * grant, the referral, the admin push and the lead claim. Below any of
       * those, refusing the login would mean unpicking work already done.
       */
      if (searchParams.get("mode") === "login") {
        const refused = await rejectNewOAuthLogin({ supabase, user });
        if (refused) {
          return signedOutRedirect(request, origin, searchParams.get("next"), searchParams.get("from"));
        }
      }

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
      if (next) {
        destination = safeRedirect(next, "/home");
      } else {
        /**
         * ⚠️ THERE IS NO SECOND ONBOARDING TO SEND ANYONE TO. /start is the
         * onboarding and it finishes before the account exists, so every account
         * arrives done — this used to read `onboarding_completed` and route to
         * /onboarding when it was false, and that route is gone.
         *
         * `?welcome=1` is what raises the first-run screen. The old flow set a
         * sessionStorage key on the last step of OnboardingFlow, which this path
         * never touches; a URL parameter survives the redirect that
         * sessionStorage set on the server could not.
         */
        destination = claimedLead ? "/home?welcome=1" : "/home";
      }

      /**
       * ⚠️ AN ACCOUNT WITH NO LEAD IS STILL FINISHED, AND THIS IS WHAT SAYS SO.
       * The claim writes `onboarding_completed` for everyone who came through
       * /start; this covers the only other way in, the `?fallback=1` outage path
       * at /signup. Leaving the flag false used to mean "send them to
       * /onboarding" and now means something worse — the flag ALSO gates credits
       * (lib/billing/creditGate.js treats onboarding-time scraping as free and
       * the same action later as metered) and hides the Getting Started
       * checklist. An account stuck at false would sit outside both, forever,
       * with no flow left that could ever flip it.
       *
       * They arrive with no website on file, which the checklist's first item
       * ("Review brand kit") is where they fix.
       */
      if (isNewUser && !claimedLead) {
        try {
          await supabase
            .from("user_profiles")
            .update({
              onboarding_completed: true,
              onboarding_completed_at: new Date().toISOString(),
            })
            .eq("user_id", user.id);
        } catch (err) {
          console.error("[auth/callback] completing onboarding failed:", err?.message);
        }
      }

      /**
       * ⚠️ EVERYTHING BELOW IS TRUE OF A NEW ACCOUNT REGARDLESS OF WHERE IT IS
       * BEING SENT, WHICH IS WHY IT SITS OUTSIDE THE ROUTING DECISION ABOVE.
       * Both of these used to live inside the `else`, so a signup that arrived
       * carrying a `next` — a stranger bounced off a guarded page, or anyone who
       * reached /start or /signup with one attached — was never counted and never
       * attributed. The account was real; only our record of it was missing.
       */
      let clearAttribution = false;
      if (isNewUser) {
        /**
         * ⚠️ THE ONE MOMENT AN ACCOUNT ACTUALLY EXISTS, REPORTED FROM HERE.
         *
         * This used to append `?signup=1` to the destination and let a Meta
         * Events Manager URL rule turn that into a Lead. It counted one signup as
         * FIVE: Meta's rule engine re-reads the address bar on every history
         * change, and WorkspaceContext performs one on every panel open, so a new
         * account clicking around /home re-fired it repeatedly. Measured
         * 2026-09-05 — 5 leads against 2 landing page views and 1 real account,
         * pricing the campaign at $4.94 per signup against a true $24.71.
         *
         * ⚠️ THE PARAMETER IS GONE, NOT FIXED. A signup is a fact only this
         * server holds; carrying it to the browser through a query string means
         * anything that bookmarks, shares or re-visits that URL reports an
         * account that was never created. That channel WAS the bug.
         *
         * ⚠️ `after()` IS WHAT MAKES IT FREE. The callback returns its redirect
         * first and the POST runs once the response is sent, so this costs the
         * person signing up nothing. It is best-effort rather than a durable
         * queue — the right trade while a lost marketing event is worth far less
         * than a slower signup. Revisit at hundreds of signups a day.
         *
         * ⚠️ `event_id` IS THE USER ID, NEVER A RANDOM VALUE. It is how Meta
         * collapses a duplicate, so it has to be stable for this conversion — a
         * retry, or a browser event added later for match quality, must dedupe
         * against it rather than count twice.
         */
        const capiEmail = user.email;
        const capiAttribution = parseAttribution(request.cookies.get(ATTRIBUTION_COOKIE)?.value);
        after(async () => {
          await sendConversion({
            eventName: "Lead",
            eventId: user.id,
            email: capiEmail,
            eventSourceUrl: absoluteUrl(request, origin, destination),
            cookies: {
              fbp: request.cookies.get("_fbp")?.value || null,
              fbc: request.cookies.get("_fbc")?.value || null,
            },
            attribution: capiAttribution,
            clientIp: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null,
            userAgent: request.headers.get("user-agent"),
            userId: user.id,
          });
        });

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

      const response = NextResponse.redirect(absoluteUrl(request, origin, destination));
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

/**
 * Where a relative destination actually lives, from inside this handler.
 *
 * Production sits behind a proxy, so `origin` is the internal host and only
 * `x-forwarded-host` names the domain the browser knows. Dev has no proxy and
 * must not be rewritten to https.
 */
function absoluteUrl(request, origin, destination) {
  const forwardedHost = request.headers.get("x-forwarded-host");
  const isLocalEnv = process.env.NODE_ENV === "development";
  if (!isLocalEnv && forwardedHost) return `https://${forwardedHost}${destination}`;
  return `${origin}${destination}`;
}

/**
 * Send a refused log-in back to the landing page with no session left behind.
 *
 * ⚠️ THE COOKIE DELETIONS ARE NOT BELT-AND-BRACES. `signOut()` wrote its
 * clearances through `next/headers`, and this handler returns a redirect it
 * built itself — exactly the ambiguity `services/database/route.js` was written
 * to avoid. Naming the cookies on the response we actually return is the only
 * version of this that cannot leave a browser holding a session for an account
 * that no longer exists.
 *
 * `error=email_not_found` is what raises the log-in modal on arrival and puts
 * the "Sign up" link under the message — see hooks/auth/useAuthGate.js.
 */
function signedOutRedirect(request, origin, next, from) {
  const params = new URLSearchParams({ error: "email_not_found" });
  const safeNext = safeRedirect(next, "");
  if (safeNext) params.set("next", safeNext);

  /**
   * ⚠️ BACK TO THE PAGE THE LOG-IN WAS OPENED ON, NOT ALWAYS THE LANDING PAGE.
   * This hardcoded "/" until /start grew a log-in link, and then a stranger who
   * mis-clicked Log in on the onboarding flow was refused correctly and dumped
   * on the marketing page — losing the flow they were in, which is the exact
   * mistake the link exists to undo. safeRedirect keeps it a local path.
   */
  const dest = safeRedirect(from, "/");

  const response = NextResponse.redirect(absoluteUrl(request, origin, `${dest}?${params}`));
  for (const cookie of request.cookies.getAll()) {
    if (cookie.name.startsWith("sb-")) response.cookies.delete(cookie.name);
  }
  return response;
}

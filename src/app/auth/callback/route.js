import { createServerClient } from "@/services";
import { NextResponse, after } from "next/server";
import { safeRedirect } from "@/lib/utils/safeRedirect";
import { grantSignupCredits, attributeReferral } from "@/lib/billing/credits";
import { ATTRIBUTION_COOKIE, parseAttribution } from "@/lib/utils/attribution";
import { sendAdminPush } from "@/services/push/sendAdminPush";
import { LEAD_COOKIE, clearLeadCookie } from "@/lib/onboarding/leadToken";
import { findLeadTokenByEmail } from "@/lib/onboarding/leadStore";
import { claimLeadForUser } from "@/services/onboarding/claimLead";
import { readFactsForUser } from "@/services/brand/readBusinessFacts";
import { createAdminClient } from "@/services/database/admin";
import { rejectNewOAuthLogin } from "@/lib/auth/rejectNewOAuthLogin";
import { rejectExistingOAuthSignup } from "@/lib/auth/rejectExistingOAuthSignup";
import { sendConversion } from "@/services/meta/conversionsApi";

/**
 * ⚠️ This route claims a lead, which downloads a logo and two page screenshots
 * and writes a brand kit — real work on the redirect out of signup, worth the
 * higher ceiling. The alternative, claiming afterwards, is what put finished
 * accounts back into onboarding.
 */
// 300, not 120: the deep read of their site (readFactsForUser) runs in after() on this function.
export const maxDuration = 300;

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
       * ⚠️ This runs before anything is provisioned, and that ordering is the
       * whole trick. `?mode=login` means the person came from the log-in modal,
       * where "Continue with Google" is a promise that no account is being
       * created. Google cannot keep that promise on its own — OAuth signs up
       * whoever is not already there — so we keep it here, above the credit
       * grant, the referral, the admin push and the lead claim. Below any of
       * those, refusing the login would mean unpicking work already done.
       */
      const mode = searchParams.get("mode");
      if (mode === "login") {
        const refused = await rejectNewOAuthLogin({ supabase, user });
        if (refused) {
          return signedOutRedirect(request, origin, {
            next: searchParams.get("next"),
            from: searchParams.get("from"),
            error: "email_not_found",
          });
        }
      }

      /**
       * ⚠️ The same promise, from the other direction, and it belongs at the same
       * height. `?mode=signup` means the person came from the sign-up drawer,
       * where "Continue with Google" says an account is being created. OAuth
       * keeps that promise for a stranger and quietly breaks it for a customer:
       * an address that already has an account is signed straight into it, and
       * nothing on screen ever says so. Someone who meant to open a second
       * account was returned to their first one instead.
       *
       * ⚠️ Above the claim, which is the part that can destroy data. The lead
       * cookie is still in the browser here, so an established account allowed
       * past this line has a brand new /start analysis copied over its existing
       * brand kit, industry and survey answers by claimLeadForUser below.
       *
       * ⚠️ It refuses, it does not delete — see the file for why that asymmetry
       * against the log-in guard above is deliberate.
       */
      if (mode === "signup") {
        const refused = await rejectExistingOAuthSignup({ supabase, user });
        if (refused) {
          return signedOutRedirect(request, origin, {
            next: searchParams.get("next"),
            from: searchParams.get("from"),
            error: "account_exists",
            /**
             * ⚠️ The address rides back, and only the server knows it. Which
             * Google account they picked is decided inside Google's own account
             * chooser, so the page they came from cannot name it — and "an
             * account already exists" without saying which one is the version of
             * this message that helps nobody. It is the reader's own address, in
             * their own browser, and /start strips it from the URL the moment it
             * has been read.
             *
             * `step=signup` puts them back in the drawer they left rather than
             * at the top of a finished analysis, since the flow's own popstate
             * handler reads that parameter on mount.
             */
            params: { step: "signup", email: user.email || "" },
          });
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
       * ⚠️ The claim runs here, above the destination decision. This callback
       * routes on `onboarding_completed`, and the claim is what sets it — someone
       * who just spent twenty minutes on /start answering the website, the
       * business confirmation, the survey and the industry has finished
       * onboarding before the account even existed. Claiming later (what
       * ClaimLead in the platform layout does) would land after the routing
       * decision is already made.
       *
       * ⚠️ It never blocks the login. claimLeadForUser swallows its own failures
       * and this catches whatever escapes; the worst case is the slower path
       * where ClaimLead picks it up on the next page load.
       */
      /**
       * ⚠️ No cookie on a brand-new account usually means the confirmation link
       * was opened on another device. Their /start run is found by the email
       * Supabase just confirmed instead. See findLeadTokenByEmail.
       */
      const leadToken = request.cookies.get(LEAD_COOKIE)?.value
        || (isNewUser ? await findLeadTokenByEmail(user.email) : null);
      let claimedLead = false;
      let tutorialConversationId = null;
      // ⚠️ Refused is not the same as claimed-and-done. The claim turns away an
      // account that already has a business rather than overwriting it, and a
      // lead nobody has taken is still worth the cookie it is reached by — see
      // the deletion at the foot of this handler.
      let refusedLead = false;
      if (leadToken) {
        try {
          const result = await claimLeadForUser({ supabase, user, token: leadToken });
          claimedLead = Boolean(result?.claimed);
          tutorialConversationId = result?.tutorialConversationId || null;
          refusedLead = result?.reason === "account_not_empty";
          // ⚠️ THE DEEP READ STARTS THE MOMENT THE ACCOUNT EXISTS, after the redirect. The welcome
          // tutorial walks them into the brand kit next, which shows it as still reading.
          if (claimedLead) after(() => readFactsForUser(createAdminClient(), user.id));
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
         * ⚠️ There is no second onboarding to send anyone to. /start is the
         * onboarding and it finishes before the account exists, so every account
         * arrives done.
         *
         * `?welcome=1` is what raises the first-run screen — a URL parameter
         * survives the redirect in a way a sessionStorage key set on the server
         * could not.
         *
         * Straight into the tutorial's thread when the claim made one, so the
         * first page is the intro rather than a blank chat that finds it.
         */
        const home = tutorialConversationId ? `/home/${tutorialConversationId}` : "/home";
        destination = claimedLead ? `${home}?welcome=1` : "/home";
      }

      /**
       * ⚠️ An account with no lead is still finished, and this is what says so.
       * The claim writes `onboarding_completed` for everyone who came through
       * /start; this covers the only other way in, the `?fallback=1` outage path
       * at /signup. Leaving the flag false would strand the account: the flag
       * also gates credits (lib/billing/creditGate.js treats onboarding-time
       * scraping as free and the same action later as metered) and hides the
       * Getting Started checklist, and no other flow can ever flip it.
       *
       * They arrive with no website on file, which the checklist's first item
       * ("Review brand kit") is where they fix.
       */
      if (isNewUser && !claimedLead) {
        try {
          // The service client: a user's own session may not set this flag (the profile guard,
          // supabase/migrations/20261011_guard_profile_privileged_columns.sql).
          await createAdminClient()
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
       * ⚠️ Everything below is true of a new account regardless of where it is
       * being sent, so it has to sit outside the routing decision above — a
       * signup that arrives carrying a `next` (a stranger bounced off a guarded
       * page, or anyone who reached /start or /signup with one attached) still
       * has to be counted and attributed.
       */
      let clearAttribution = false;
      if (isNewUser) {
        /**
         * ⚠️ The one moment an account actually exists, reported from here via
         * CAPI — never through a query string. A signup is a fact only this
         * server holds; carrying it to the browser through something like
         * `?signup=1` lets a client-side URL rule re-fire on every history
         * change or panel open, and anything that bookmarks, shares or re-visits
         * that URL reports an account that was never created.
         *
         * ⚠️ `after()` is what makes it free. The callback returns its redirect
         * first and the POST runs once the response is sent, so this costs the
         * person signing up nothing. It is best-effort rather than a durable
         * queue — the right trade while a lost marketing event is worth far less
         * than a slower signup. Revisit at hundreds of signups a day.
         *
         * ⚠️ `event_id` is the user id, never a random value. It is how Meta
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
         * ⚠️ Written once, on the new-account turn, and never again. It answers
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
      //
      // ⚠️ A refused claim is the exception: the row is still unclaimed and still
      // belongs to whoever creates the account it was meant for, so the cookie is
      // the only way back to it.
      if (leadToken && !refusedLead) clearLeadCookie(response);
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
 * Send a refused sign-in back where it came from with no session left behind.
 *
 * ⚠️ The cookie deletions are not belt-and-braces. `signOut()` wrote its
 * clearances through `next/headers`, and this handler returns a redirect it
 * built itself — exactly the ambiguity `services/database/route.js` was written
 * to avoid. Naming the cookies on the response we actually return is the only
 * version of this that cannot leave a browser holding a session for an account
 * it is not supposed to be in.
 *
 * ⚠️ The error code is a parameter because there are two refusals, and they
 * are opposites: `email_not_found` is a log-in for an account that does not
 * exist, `account_exists` is a sign-up for one that already does. Both land back
 * on the page the reader was on and both leave nothing behind, which is why they
 * share this function rather than a copy of it. What each code then puts on
 * screen is the caller's business — see hooks/auth/useAuthGate.js for the modal
 * and LeadFlow for /start's own handling.
 *
 * @param {{ next?: string|null, from?: string|null, error: string,
 *          params?: Record<string, string> }} options
 */
function signedOutRedirect(request, origin, { next, from, error, params: extra } = {}) {
  const params = new URLSearchParams({ error });
  const safeNext = safeRedirect(next, "");
  if (safeNext) params.set("next", safeNext);
  // Anything the specific refusal needs to say on the other side. Values are
  // ours (an address the server just read off the session), never echoed input.
  for (const [key, value] of Object.entries(extra || {})) {
    if (value) params.set(key, value);
  }

  /**
   * ⚠️ Back to the page the log-in was opened on, not always the landing page.
   * A stranger who mis-clicks Log in mid-flow (e.g. on /start) and gets refused
   * must land back where they were, not dumped on the marketing page — losing the
   * flow they were in is the exact mistake this link exists to undo. safeRedirect
   * keeps it a local path.
   */
  const dest = safeRedirect(from, "/");

  const response = NextResponse.redirect(absoluteUrl(request, origin, `${dest}?${params}`));
  for (const cookie of request.cookies.getAll()) {
    if (cookie.name.startsWith("sb-")) response.cookies.delete(cookie.name);
  }
  return response;
}

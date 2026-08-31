"use client";

import { useEffect, useRef } from "react";
import { mutate } from "swr";
import { LANDING_AUDITS_KEY } from "@/hooks/landingPage/useLandingAudits";

/**
 * Hands a new account whatever Blot already worked out about them.
 *
 * ⚠️ IT RUNS HERE RATHER THAN IN /auth/callback, AND THAT IS DELIBERATE. There
 * are two ways into a new account — the Google round trip and an email
 * confirmation link opened in whatever browser the reader happened to be in —
 * and only one of them goes through the callback. This sits on the first
 * authenticated PAGE, which both paths reach, so neither has to remember.
 *
 * It also keeps the claim off the critical path of signing in. The callback is
 * already doing credit grants, referral attribution and an awaited push, and a
 * failure there is a failed login; a failure here is a retry on the next load.
 *
 * ⚠️ THE NO-LEAD CASE MUST STAY FREE. Every signed-in user mounts this, and
 * almost none of them came from /start. The route checks the httpOnly cookie
 * before it does anything else — no auth round trip, no query — so for everyone
 * else this is one request that reads a cookie and returns.
 *
 * ⚠️ ONCE PER TAB, VIA sessionStorage. The claim itself is idempotent (Postgres
 * decides, on `claimed_by IS NULL`), so a double fire is safe rather than
 * harmful. This just stops it happening on every client-side navigation.
 *
 * ⚠️ IN PRACTICE THE CALLBACK USUALLY WINS THE RACE AND THIS RETURNS
 * "already_claimed", WHICH IS THE INTENDED OUTCOME. /auth/callback has to claim
 * before it decides where to send someone, so for the Google path the work is
 * done by the time this mounts. What is left for this file is the email
 * confirmation link opened in a different browser, where there is no callback at
 * all — and on that path it also has to raise the welcome screen the callback
 * would have raised with ?welcome=1.
 */

const ONCE_KEY = "blot:leadClaimAttempted";

export default function ClaimLead() {
  const firedRef = useRef(false);

  useEffect(() => {
    if (firedRef.current) return;
    firedRef.current = true;

    try {
      if (sessionStorage.getItem(ONCE_KEY) === "1") return;
      sessionStorage.setItem(ONCE_KEY, "1");
    } catch {
      // Private mode or blocked storage. Falling through costs one extra
      // request on a navigation, which the idempotent route absorbs.
    }

    fetch("/api/onboarding/claim", { method: "POST" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data?.claimed) return;
        // Everything below was fetched before any of it existed. Without these
        // the new account looks empty until something else happens to
        // revalidate them.
        mutate("brand-kit");
        mutate("getting-started");
        mutate("onboarding-status");
        /**
         * ⚠️ THE AUDIT LIST IS THE ONE THAT ACTUALLY BITES, because the welcome
         * screen decides whether to offer "Review your landing page analysis"
         * from it. Its SWR key was not in this list, so on the slow path the
         * brand kit card appeared and the page analysis card silently did not —
         * the analysis was in the database, the screen just never asked again.
         */
        mutate(LANDING_AUDITS_KEY);

        /**
         * The welcome screen, for the path /auth/callback never runs on. There
         * the destination is `/home?welcome=1`; here the page is already loaded,
         * so the session key WorkspaceContext also reads is the way to raise it.
         * A reload is not needed — the context reads the key on mount and this
         * component mounts inside a layout that is already past that point, so
         * the redirect below is what gets it read.
         */
        try { sessionStorage.setItem("blot:welcomeFlow", "true"); } catch {}
        if (window.location.pathname.startsWith("/onboarding")) {
          // They finished onboarding on /start. Being parked on /onboarding is
          // the stale half of the decision the callback could not make.
          window.location.replace("/home");
        }
      })
      .catch(() => {
        // Nothing to tell the user. The lead row is untouched on a failure, so
        // the next page load tries again.
      });
  }, []);

  return null;
}

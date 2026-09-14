"use client";

import { useEffect, useRef } from "react";
import { mutate } from "swr";
import { LANDING_AUDITS_KEY } from "@/hooks/landingPage/useLandingAudits";

/**
 * Hands a new account whatever Blot already worked out about them.
 *
 * ⚠️ It runs on the first authenticated page because an email confirmation link
 * opened in another browser never goes through /auth/callback. On the Google
 * path the callback usually claims first, and this returns "already_claimed".
 * A failure here is a retry on the next load, not a failed login.
 *
 * ⚠️ The no-lead case must stay cheap. Every signed-in user mounts this, and the
 * route checks the httpOnly cookie before any auth call or query.
 *
 * Once per tab via sessionStorage. The claim is idempotent (it writes only where
 * `claimed_by IS NULL`), so a double fire is safe.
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
        mutate("tutorial");
        mutate("onboarding-status");
        // The tutorial's page step opens the most recent audit, and its
        // background job decides whether to run from whether one exists.
        mutate(LANDING_AUDITS_KEY);

        // The claim enrolls the welcome tutorial in the database, so /home finds
        // it even when the confirmation link opens in another browser.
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

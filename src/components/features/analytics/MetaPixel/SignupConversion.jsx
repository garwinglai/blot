"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";

/**
 * Fire the signup conversion events when a real account has just been created.
 *
 * ⚠️ WITHOUT THIS THE PIXEL RECORDS NO CONVERSION AT ALL, AND THAT IS THE BUG
 * THAT STARTED EVERYTHING. The pixel fired 5,680 PageViews and ~50 button
 * clicks in 28 days and not one completed action — so Meta had nothing to
 * optimise toward, and a live campaign reported 14 "leads" against zero rows in
 * the database. Every event upstream of here is a CLICK: "Try Free" opens a
 * form, "Continue with Google" opens a consent screen, and either can be
 * abandoned. This is the first moment an account actually exists.
 *
 * `?signup=1` is set by auth/callback ONLY when grantSignupCredits reports a new
 * user, and that is idempotent per account — so the parameter appears exactly
 * once in an account's lifetime. See auth/callback/route.js.
 *
 * ⚠️ THE PARAM IS STRIPPED THE MOMENT IT FIRES. A refresh of
 * /onboarding?signup=1 would otherwise register a second signup for the same
 * person, and inflated conversion counts are worse than none: they look like
 * success and teach Meta to buy more of whatever produced them.
 *
 * No fbq guard beyond existence, deliberately: MetaPixel skips the whole loader
 * under Global Privacy Control, so on an opted-out reader `fbq` is undefined and
 * this quietly does nothing. That is the promise the loader makes, kept here by
 * not working around it.
 *
 * ⚠️ BOTH EVENTS FIRE, AND Lead IS THE ONE THAT MATTERS TODAY. The live ad set
 * was published against custom_event_type LEAD, and Meta REJECTS a conversion
 * event change on a published ad set ("create a new ad set" — probed on the live
 * ad set, v25.0). Firing Lead makes the RUNNING campaign work instead of
 * stranding its spend and its learning. CompleteRegistration is the more precise
 * event for account creation and is what future campaigns should optimise on, so
 * it fires too.
 *
 * This is NOT the split-signal problem. That is one meaning spread across
 * several names, where Meta can only watch one and therefore learns from a
 * fraction. Here every signup fires BOTH, so each event carries the full count
 * and either can be optimised on at full strength.
 */

/**
 * Lead first: it is what the live ad set is already waiting for.
 * CompleteRegistration second: the precise event for an account being created.
 */
const SIGNUP_EVENTS = ["Lead", "CompleteRegistration"];

export default function SignupConversion() {
  const params = useSearchParams();

  useEffect(() => {
    if (params.get("signup") !== "1") return;
    if (typeof window === "undefined" || typeof window.fbq !== "function") return;

    for (const event of SIGNUP_EVENTS) window.fbq("track", event);

    const url = new URL(window.location.href);
    url.searchParams.delete("signup");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
  }, [params]);

  return null;
}

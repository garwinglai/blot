"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";

/**
 * Fire CompleteRegistration when a real account has just been created.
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
 */
export default function SignupConversion() {
  const params = useSearchParams();

  useEffect(() => {
    if (params.get("signup") !== "1") return;
    if (typeof window === "undefined" || typeof window.fbq !== "function") return;

    window.fbq("track", "CompleteRegistration");

    const url = new URL(window.location.href);
    url.searchParams.delete("signup");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
  }, [params]);

  return null;
}

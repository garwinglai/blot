"use client";

import { useEffect } from "react";

/**
 * Persists a ?ref=<referrerId> from a referral link into a cookie so the referral
 * survives the signup round trip (email verification / OAuth) and gets attributed
 * in the auth callback. Renders nothing.
 */
export default function ReferralCapture() {
  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get("ref");
    if (ref) {
      document.cookie = `blot_ref=${encodeURIComponent(ref)}; path=/; max-age=2592000; samesite=lax`;
    }
  }, []);
  return null;
}

"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  ATTRIBUTION_COOKIE, ATTRIBUTION_MAX_AGE_DAYS,
  readTouch, mergeTouch, parseAttribution, serializeAttribution,
} from "@/lib/utils/attribution";

/**
 * Remember where a visitor came from, so a signup can say so for itself.
 *
 * ⚠️ THE POINT IS TO BE ABLE TO CHECK META RATHER THAN BELIEVE IT. A live
 * campaign reported 14 leads against zero rows in the database, and settling
 * which was right took a session of digging. Stored here, that is one query.
 *
 * Runs on every route change, not just first paint: an ad click can land on any
 * page, and Next's client navigation means later arrivals never remount.
 *
 * A first-party cookie rather than localStorage because the OAuth round trip
 * leaves the origin and comes back — the callback reads this server side to
 * stamp the new account. Nothing here is sent anywhere; it is our own record.
 */
export default function AttributionCapture() {
  const pathname = usePathname();
  const params = useSearchParams();

  useEffect(() => {
    const touch = readTouch(params.toString(), new Date().toISOString());
    // Nothing to record. Crucially NOT a reason to clear what we already hold:
    // people click an ad, leave, and come back by typing the address in.
    if (!touch) return;

    const existing = parseAttribution(
      document.cookie.split("; ").find((c) => c.startsWith(`${ATTRIBUTION_COOKIE}=`))?.split("=").slice(1).join("="),
    );
    const merged = mergeTouch(existing, touch);
    const maxAge = ATTRIBUTION_MAX_AGE_DAYS * 24 * 60 * 60;
    document.cookie =
      `${ATTRIBUTION_COOKIE}=${serializeAttribution(merged)}; path=/; max-age=${maxAge}; SameSite=Lax`;
  }, [pathname, params]);

  return null;
}

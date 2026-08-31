"use client";

import { useEffect, useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";

/**
 * Per-tab gap warning. Each tab passes its own scope; the banner lists only
 * the fields relevant to that scope. Dismissal is keyed to {scrape, scope}
 * so dismissing the Business banner doesn't hide the Brand banner, and a
 * re-import re-surfaces both.
 *
 * Shows only when:
 *   - the user has imported a website (source_url present)
 *   - at least one tracked field in this scope is empty
 *   - user hasn't dismissed this scrape's banner for this scope
 */

const SCOPES = {
  business: (bk) => {
    const b = bk.business || {};
    const out = [];
    if (!b.business_description?.trim()) out.push("description");
    if (!b.target_audience?.trim()) out.push("audience");
    if (!b.industry?.trim()) out.push("industry");
    return out;
  },
  brand: (bk) => {
    const out = [];
    if (!Array.isArray(bk.voice) || bk.voice.length === 0) out.push("tone of voice");
    return out;
  },
  // ⚠️ SPLIT OUT OF ONE "creative" SCOPE when Voice and Avatar became separate
  // tabs. A scope must list only fields the tab it renders on can actually fix
  // — a banner naming "pain points" above a page with no pain-points field is a
  // dead end, and the fastest way to teach someone to dismiss every banner.
  voice: (bk) => {
    const out = [];
    if (!Array.isArray(bk.brandVoiceExamples) || bk.brandVoiceExamples.length === 0) {
      out.push("brand voice examples");
    }
    if (!bk.positioningNotes?.trim()) out.push("positioning");
    return out;
  },
  /**
   * ⚠️ A WITHHELD FIELD IS NOT A GAP. On /start the pain points and use cases
   * are stripped server-side before the row reaches the browser — they are what
   * signing up buys — so both arrays arrive empty while Blot has in fact found
   * six and seven of them. Reading emptiness alone printed "we couldn't pull
   * these from your site" directly above a lock counting them.
   *
   * `withheld` is set only by useLeadBrandKit, so this is a no-op on the
   * signed-in tab, where an empty array really does mean nothing was found.
   */
  avatar: (bk) => {
    const out = [];
    const hidden = new Set(bk.withheld || []);
    const missing = (key) => !hidden.has(key) && (!Array.isArray(bk[key]) || bk[key].length === 0);
    if (!bk.business?.target_audience?.trim()) out.push("who they are");
    if (missing("painPoints")) out.push("pain points");
    if (missing("useCases")) out.push("use cases");
    return out;
  },
};

export default function ScrapeGapsBanner({ brandKit, scope }) {
  const computeFields = SCOPES[scope];
  const lastScrapedAt = brandKit.business?.last_scraped_at || null;
  const sourceUrl = brandKit.business?.source_url || null;

  const dismissKey =
    lastScrapedAt && scope ? `brand-kit-gaps-dismissed:${lastScrapedAt}:${scope}` : null;
  const [dismissed, setDismissed] = useState(false);

  // Re-read dismissal state whenever the scrape/scope key changes (covers
  // re-imports by re-surfacing the banner if the user dismissed an older
  // scrape's banner for this scope).
  useEffect(() => {
    if (!dismissKey || typeof window === "undefined") {
      setDismissed(false);
      return;
    }
    setDismissed(window.localStorage.getItem(dismissKey) === "1");
  }, [dismissKey]);

  if (!computeFields || !sourceUrl || dismissed) return null;

  const fields = computeFields(brandKit);
  if (fields.length === 0) return null;

  const handleDismiss = () => {
    setDismissed(true);
    if (dismissKey && typeof window !== "undefined") {
      window.localStorage.setItem(dismissKey, "1");
    }
  };

  return (
    <div className="mb-6 flex gap-3 rounded-md bg-apricot/10 px-4 py-3">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-ink">
          We couldn&apos;t pull these from your site
        </p>
        <p className="text-xs text-slate mt-1 leading-relaxed">
          {fields.join(", ")}. Add them manually below to sharpen Blot&apos;s recommendations.
        </p>
      </div>
      <button
        type="button"
        onClick={handleDismiss}
        className="text-slate hover:text-ink shrink-0 self-start p-0.5"
        aria-label="Dismiss"
      >
        <XMarkIcon className="w-4 h-4" />
      </button>
    </div>
  );
}

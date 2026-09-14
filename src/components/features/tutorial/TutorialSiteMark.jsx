"use client";

import { GlobeAltIcon } from "@heroicons/react/24/outline";
import { hostOf } from "@/lib/utils/webUrl";
import { useTutorial } from "@/contexts/TutorialContext";

/**
 * The owner's mark, on the card that asks to read their site. Their logo beside
 * their domain makes the card a question about their business, not a consent
 * dialog.
 *
 * ⚠️ A plain <img>, not next/image. The URL is a signed Supabase storage URL that
 * expires and differs per account, so the optimizer has nothing to cache.
 *
 * Degrades to a globe when there is no logo asset (resolveBrandLogoUrl returns
 * null rather than a screenshot).
 *
 * ⚠️ The tile is white in both themes. We store no colour data about the logo,
 * and most primary logos are made to sit on white, so a theme-flipping background
 * would hide dark wordmarks in dark mode. A white-on-transparent mark is still
 * invisible here, which is why the domain sits right beside it.
 */
export default function TutorialSiteMark() {
  const { signals } = useTutorial();
  const host = hostOf(signals?.siteUrl);
  if (!host) return null;

  return (
    <span
      title={host}
      /* ⚠️ coal and white, not slate and paper. Slate and paper flip with the
         theme, so on this fixed white tile they fade out in dark mode. `coal` is
         defined once for both themes. */
      className="grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-md border border-coal/15 bg-white"
    >
      {signals?.logoUrl ? (
        <img
          src={signals.logoUrl}
          alt=""
          className="h-full w-full object-contain p-0.5"
          onError={(e) => { e.currentTarget.style.display = "none"; }}
        />
      ) : (
        <GlobeAltIcon className="h-4 w-4 text-coal/60" />
      )}
    </span>
  );
}

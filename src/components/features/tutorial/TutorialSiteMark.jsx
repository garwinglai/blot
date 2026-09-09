"use client";

import { GlobeAltIcon } from "@heroicons/react/24/outline";
import { hostOf } from "@/lib/utils/webUrl";
import { useTutorial } from "@/contexts/TutorialContext";

/**
 * The owner's mark and their domain, on the card that asks to read their site.
 *
 * ⚠️ IT IS WHAT TURNS A CONSENT DIALOG INTO A QUESTION ABOUT THEIR BUSINESS.
 * "I will read your site" is a sentence about nothing; the same sentence over
 * their logo and `acmesupply.com` is Blot showing it already knows who they are,
 * which is the whole promise of having onboarded before signing up.
 *
 * ⚠️ A PLAIN <img>, NOT next/image. This is a signed Supabase storage URL that
 * expires and is different per account, so there is nothing for the optimizer to
 * cache and remote patterns would have to allow the whole bucket host. Every
 * other surface showing a stored asset does the same.
 *
 * ⚠️ IT DEGRADES TO A GLOBE. A brand-new account may have no logo asset at all
 * (resolveBrandLogoUrl returns null rather than handing back a homepage
 * screenshot), and a broken image icon beside their domain is worse than no
 * image at all.
 *
 * ⚠️ THE TILE IS LIGHT IN BOTH THEMES, ON PURPOSE, AND IT USED TO BE `bg-paper`.
 * That token flips with the theme (#F4EDE4 light, #151419 dark), so in dark mode
 * a black wordmark — Alo's, and most fashion and DTC marks — sat on near-black
 * and vanished. We store no colour information about the logo at all
 * (`brandKit.logo_url` is the only field), so nothing can be branched on: the
 * tile has to pick one background and be right most of the time. Light is that
 * background, because a primary logo is authored to sit on white almost
 * universally, which is the same bet every favicon chip and org avatar makes.
 *
 * ⚠️ THE REMAINING FAILURE IS A WHITE-ON-TRANSPARENT MARK, and it is not fixable
 * here. Fixing it properly means recording the logo's own luminance when the
 * brand is analysed and picking the tile from that. Until then the domain sits
 * immediately beside this, so the card still says whose business it is even when
 * the mark itself is invisible.
 *
 * ⚠️ THE MARK ONLY, NOT THE NAME AND DOMAIN UNDER IT. It used to be a stacked
 * block above the card's own title, which cost three lines to say something the
 * card says again one line later. The domain moved into the card's subline, so
 * this is the tile that sits beside it and the whole card is one row. What made
 * this worth having survives: their logo and their domain are both still on the
 * card, just not stacked into their own paragraph.
 */
export default function TutorialSiteMark() {
  const { signals } = useTutorial();
  const host = hostOf(signals?.siteUrl);
  if (!host) return null;

  return (
    <span
      title={host}
      /* ⚠️ coal AND white, NOT slate AND paper. Both of those flip with the theme,
         and once the tile stopped flipping they stopped matching it: in dark mode
         `slate` is a light grey (#9c97a6), so the border faded out on white and
         the globe below dropped to about 2.5:1. `coal` (#2a2a2e) is one of the
         handful of tokens defined once for both themes, which is exactly what a
         theme-independent surface needs. */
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

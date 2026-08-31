"use client";

import { useRef } from "react";
import { BusinessContextSection } from "@/components/features/brand/BusinessContextSection";
import VoiceTab from "@/components/features/settings/BrandKitSection/VoiceTab";
import AvatarTab from "@/components/features/settings/BrandKitSection/AvatarTab";
import LeadSectionRail from "./LeadSectionRail";
import LeadBrandMarks from "./LeadBrandMarks";
import LockedStruggles from "./LockedStruggles";

/**
 * What Blot learned about the business, before they have an account.
 *
 * ⚠️ THESE ARE THE REAL TABS, NOT COPIES OF THEM. VoiceTab and AvatarTab are the
 * same files Settings renders, driven by a `brandKit` prop that useLeadBrandKit
 * shapes out of the lead row. Nothing about them had to be loosened — they call
 * no hooks of their own, which is what made this possible. A second set of brand
 * fields written for this page would drift within a month, and the drift would
 * show up as a stranger being asked about "positioning" here and "your angle"
 * after they sign up.
 *
 * ⚠️ BUSINESS IS RENDERED VIA BusinessContextSection DIRECTLY, NOT VIA
 * BusinessTab. BusinessTab wires in ServiceAreaField, which fetches on its own
 * authenticated hook and would 401 on a public page. Going one level down gets
 * the same fields without it.
 *
 * ⚠️ NO COLOURS, TYPOGRAPHY OR LOGO SECTION HERE, and their absence is
 * deliberate rather than unfinished. Those live in `assets` and Supabase
 * storage, which need a user id to write to, so before signup there is nothing
 * behind them to show. Business, voice and avatar are exactly the three the
 * brief asked for, and they are also the three that survive with no account.
 */

const SECTIONS = [
  { id: "lead-business", label: "Business" },
  { id: "lead-voice", label: "Voice" },
  { id: "lead-avatar", label: "Avatar" },
];

export default function LeadBrandKit({ brandKit, logoUrl, colors, feedstock, onUnlock }) {
  const scrollRef = useRef(null);

  return (
    <div className="flex h-full min-h-0 gap-5">
      <div className="w-32 shrink-0">
        <LeadSectionRail sections={SECTIONS} containerRef={scrollRef} />
      </div>

      <div ref={scrollRef} className="min-w-0 flex-1 overflow-y-auto pr-1 pb-16">
        {/* scroll-mt keeps a heading clear of the top edge when the rail jumps
            to it, so the section does not land flush against the panel chrome. */}
        {/* Their own logo and palette: the one thing on this panel that is
            checked in a glance rather than read. See LeadBrandMarks. */}
        <LeadBrandMarks logoUrl={logoUrl} colors={colors} />

        <section id="lead-business" className="scroll-mt-4">
          {/* ⚠️ THE HEADINGS MATCH VoiceTab'S OWN, which already ships an h2
              ("Your Voice"). Business and Avatar have none of their own, so they
              get one here at the same weight — a rail whose three destinations
              land on differently sized headings reads as three different pages. */}
          <h2 className="mb-4 text-lg font-medium text-ink">Your Business</h2>
          <BusinessContextSection
            business={brandKit.business}
            onUpdate={brandKit.updateBusiness}
            // The audience question lives on Avatar below, next to the pain
            // points and use cases that answer the same thing.
            hideAudience
            hideAddress
          />
        </section>

        <section id="lead-voice" className="mt-10 scroll-mt-4 border-t border-silver/20 pt-8">
          <VoiceTab brandKit={brandKit} />
        </section>

        <section id="lead-avatar" className="mt-10 scroll-mt-4 border-t border-silver/20 pt-8">
          <h2 className="mb-4 text-lg font-medium text-ink">Your Buyer</h2>
          {/* ⚠️ THE ONLY WALLED HALF OF THE BRAND KIT, and the split is observed
              versus inferred — see LockedStruggles. AvatarTab takes this as a
              prop rather than being forked, so the signed-in tab and this one
              stay the same file. */}
          <AvatarTab
            brandKit={brandKit}
            lockedStruggles={
              <LockedStruggles
                painCount={feedstock?.locked_pain_points || 0}
                useCount={feedstock?.locked_use_cases || 0}
                onUnlock={onUnlock}
              />
            }
          />
        </section>
      </div>
    </div>
  );
}

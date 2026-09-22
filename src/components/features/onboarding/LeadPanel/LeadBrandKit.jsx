"use client";

import { useRef } from "react";
import { BusinessContextSection } from "@/components/features/brand/BusinessContextSection";
import VoiceTab from "@/components/features/settings/BrandKitSection/VoiceTab";
import AvatarTab from "@/components/features/settings/BrandKitSection/AvatarTab";
import { ReadOnlyFields } from "@/components/ui";
import LeadSectionRail from "./LeadSectionRail";
import LeadBrandMarks from "./LeadBrandMarks";
import LockedStruggles from "./LockedStruggles";

/**
 * What Blot learned about the business, before they have an account.
 *
 * ⚠️ These are the real tabs, not copies of them. VoiceTab and AvatarTab are
 * the same files Settings renders, driven by a `brandKit` prop that
 * useLeadBrandKit shapes out of the lead row — they call no hooks of their
 * own, which is what makes this possible. A second set of brand fields written
 * for this page would drift within a month, showing up as a stranger being
 * asked about "positioning" here and "your angle" after they sign up.
 *
 * ⚠️ Business is rendered via BusinessContextSection directly, not via
 * BusinessTab: BusinessTab wires in ServiceAreaField, which fetches on its own
 * authenticated hook and would 401 on a public page. Going one level down gets
 * the same fields without it.
 *
 * ⚠️ No colours, typography or logo section here, deliberately: those live in
 * `assets` and Supabase storage, which need a user id to write to, so there's
 * nothing behind them to show before signup.
 */

const SECTIONS = [
  { id: "lead-business", label: "Business" },
  { id: "lead-voice", label: "Voice" },
  { id: "lead-avatar", label: "Your Buyer" },
];

export default function LeadBrandKit({ brandKit, logoUrl, colors, feedstock, onUnlock }) {
  const scrollRef = useRef(null);

  return (
    <div className="flex h-full min-h-0 gap-5">
      <div className="w-32 shrink-0">
        <LeadSectionRail sections={SECTIONS} containerRef={scrollRef} />
      </div>

      {/* ⚠️ `-mx-1 px-1` is for the focus rings, not spacing: removing it clips
          them. Every field here focuses with `ring-2`, a shadow drawn outside
          the input's box, and a scroll container clips on both axes (CSS
          resolves the other axis to `auto` the moment one isn't `visible`), so
          with no horizontal padding the ring gets sliced flat down the left
          edge of every input. The negative margin gives the ring its two
          pixels back without moving the fields. */}
      <div ref={scrollRef} className="-mx-1 min-w-0 flex-1 overflow-y-auto px-1 pb-16">
        {/* ⚠️ "You can edit this once you're inside the app" lives in the panel
            header, not here: the header is `shrink-0` and never scrolls, so the
            answer stays on screen with the question even once someone scrolls
            past it to the Voice fields further down. See LeadPanel. */}
        {/* scroll-mt keeps a heading clear of the top edge when the rail jumps
            to it, so the section does not land flush against the panel chrome. */}
        {/* Their own logo and palette: the one thing on this panel that is
            checked in a glance rather than read. See LeadBrandMarks. */}
        <LeadBrandMarks logoUrl={logoUrl} colors={colors} />

        {/* ⚠️ The unlock button inside AvatarTab's locked half is unaffected:
            this context only reaches components that ask for it — the text
            primitives and the four feedstock composers — so a control that
            never consumed it, like LockedCard's button, stays live. It's the
            door out of this flow and has to keep working. */}
        <ReadOnlyFields>
        <section id="lead-business" className="scroll-mt-4">
          {/* ⚠️ The headings match VoiceTab's own h2 ("Your Voice"). Business
              and Avatar have none of their own, so they get one here at the
              same weight — a rail whose three destinations land on differently
              sized headings reads as three different pages. */}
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
          <VoiceTab brandKit={brandKit} scrapeGaps={brandKit.scrapeGaps} />
        </section>

        <section id="lead-avatar" className="mt-10 scroll-mt-4 border-t border-silver/20 pt-8">
          <h2 className="mb-4 text-lg font-medium text-ink">Your Buyer</h2>
          {/* ⚠️ The only walled half of the brand kit, split observed versus
              inferred — see LockedStruggles. AvatarTab takes this as a prop
              rather than being forked, so the signed-in tab and this one stay
              the same file. */}
          <AvatarTab
            brandKit={brandKit}
            scrapeGaps={brandKit.scrapeGaps}
            lockedStruggles={
              <LockedStruggles
                painCount={feedstock?.locked_pain_points || 0}
                useCount={feedstock?.locked_use_cases || 0}
                onUnlock={onUnlock}
              />
            }
          />
        </section>
        </ReadOnlyFields>
      </div>
    </div>
  );
}

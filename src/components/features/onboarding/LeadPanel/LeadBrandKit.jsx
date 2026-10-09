"use client";

import { useRef } from "react";
import { BusinessContextSection } from "@/components/features/brand/BusinessContextSection";
import { ReadOnlyFields } from "@/components/ui";
import { SCRIPT } from "@/content/onboardingScript";
import LeadSectionRail from "./LeadSectionRail";
import LeadBrandMarks from "./LeadBrandMarks";
import LockedCard from "./LockedCard";

/**
 * What Blot learned about the business, before they have an account. One page
 * that scrolls, named after the Brand Kit panel's tabs so they find the same
 * three things after signing up.
 *
 * ⚠️ Business and Brand are free. Business Context is walled, and the wall is
 * leadStore.toPublicBrand, not this file: its content never reaches the
 * browser, only counts (`locked`). Never render real values in that section.
 *
 * ⚠️ Business goes through BusinessContextSection directly, not BusinessTab:
 * BusinessTab wires in ServiceAreaField, which fetches on an authenticated hook
 * and would 401 on a public page.
 */

const SECTIONS = [
  { id: "lead-business", label: "Business" },
  { id: "lead-brand", label: "Brand" },
  { id: "lead-context", label: "Business Context" },
];

// The headings share one size, so the three places the rail jumps to read as
// one page rather than three.
const HEADING = "mb-4 text-lg font-medium text-ink";
const DIVIDER = "mt-10 scroll-mt-4 border-t border-silver/20 pt-8";

export default function LeadBrandKit({ business, logoUrl, colors, fonts, locked, onUnlock }) {
  const scrollRef = useRef(null);

  return (
    <div className="flex h-full min-h-0 gap-5">
      <div className="w-32 shrink-0">
        <LeadSectionRail sections={SECTIONS} containerRef={scrollRef} />
      </div>

      {/* ⚠️ `-mx-1 px-1` is for the focus rings, not spacing: a scroll container
          clips on both axes, which slices every input's ring-2 shadow flat down
          the left edge. The negative margin gives the ring its pixels back. */}
      <div ref={scrollRef} className="-mx-1 min-w-0 flex-1 overflow-y-auto px-1 pb-16">
        {/* scroll-mt keeps a heading clear of the top edge when the rail jumps to it. */}
        <section id="lead-business" className="scroll-mt-4">
          <h2 className={HEADING}>Your Business</h2>
          <ReadOnlyFields>
            <BusinessContextSection business={business} onUpdate={() => {}} hideAddress />
          </ReadOnlyFields>
        </section>

        <section id="lead-brand" className={DIVIDER}>
          <h2 className={HEADING}>Your Brand</h2>
          <LeadBrandMarks logoUrl={logoUrl} colors={colors} fonts={fonts} />
        </section>

        <section id="lead-context" className={DIVIDER}>
          <h2 className={HEADING}>Business Context</h2>
          <LockedCard text={SCRIPT.wall.context(locked || {})} onUnlock={onUnlock} />
        </section>
      </div>
    </div>
  );
}

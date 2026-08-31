"use client";

import { ScrapeGapsBanner } from "../../brand/ScrapeGapsBanner";
import { BusinessContextSection } from "../../brand/BusinessContextSection";
import ServiceAreaField from "./ServiceAreaField";

export default function BusinessTab({ brandKit }) {
  return (
    <>
      <ScrapeGapsBanner brandKit={brandKit} scope="business" />
      {/* Brand Kit holds WHERE THIS BUSINESS OPERATES as durable data: an address,
          or the cities it serves. Still no renderAdRegion — that region picker
          pinned a standing region that overrode Blot's per-campaign judgement, and
          stays retired. The service area is a fact Blot reads, not an override:
          it is what lets a local business with no street address be targeted at
          all, which before 2026-08-16 it could not be. */}
      <BusinessContextSection
        business={brandKit.business}
        onUpdate={brandKit.updateBusiness}
        suppressGapBanner
        hideAudience
        serviceAreaField={<ServiceAreaField />}
      />
    </>
  );
}

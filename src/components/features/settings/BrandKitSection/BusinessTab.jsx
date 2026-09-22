"use client";

import { ScrapeGapsBanner } from "../../brand/ScrapeGapsBanner";
import { BusinessContextSection } from "../../brand/BusinessContextSection";
import ServiceAreaField from "./ServiceAreaField";

export default function BusinessTab({ brandKit, scrapeGaps = null }) {
  return (
    <>
      <ScrapeGapsBanner gaps={scrapeGaps} scope="business" />
      {/* Where the business operates (an address, or the cities it serves) is a
          fact Blot reads, not an override. No renderAdRegion here, because a
          standing region would override Blot's per-campaign targeting. */}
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

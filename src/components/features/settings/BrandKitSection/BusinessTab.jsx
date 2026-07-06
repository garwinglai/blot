"use client";

import { ScrapeGapsBanner } from "../../brand/ScrapeGapsBanner";
import { BusinessContextSection } from "../../brand/BusinessContextSection";

export default function BusinessTab({ brandKit }) {
  return (
    <>
      <ScrapeGapsBanner brandKit={brandKit} scope="business" />
      <BusinessContextSection
        business={brandKit.business}
        onUpdate={brandKit.updateBusiness}
        suppressGapBanner
        renderAdRegion
      />
    </>
  );
}

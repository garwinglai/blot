"use client";

import { ScrapeGapsBanner } from "../../brand/ScrapeGapsBanner";
import { BusinessContextSection } from "../../brand/BusinessContextSection";

export default function BusinessTab({ brandKit }) {
  return (
    <>
      <ScrapeGapsBanner brandKit={brandKit} scope="business" />
      {/* Address-only: Brand Kit holds the business ADDRESS (durable data). The
          region + radius are Blot's per-campaign decision, made at plan time —
          not a saved default here. So no renderAdRegion (that region picker + its
          campaign_defaults.geo write are retired). */}
      <BusinessContextSection
        business={brandKit.business}
        onUpdate={brandKit.updateBusiness}
        suppressGapBanner
      />
    </>
  );
}

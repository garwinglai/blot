"use client";

import { useState } from "react";
import { ScrapeGapsBanner } from "../../brand/ScrapeGapsBanner";
import { BusinessContextSection } from "../../brand/BusinessContextSection";
import ServiceAreaField from "./ServiceAreaField";
import ProfileFieldDrawer from "./ProfileFieldDrawer";
import { lockPropsFor } from "../../brand/LockToggle";

export default function BusinessTab({ brandKit, scrapeGaps = null }) {
  // Description and Audience edit in a drawer, like Business Context rows.
  const [field, setField] = useState(null);
  const business = brandKit.business;

  return (
    <>
      <ScrapeGapsBanner gaps={scrapeGaps} scope="business" />
      {/* Where the business operates (an address, or the cities it serves) is a
          fact Blot reads, not an override. No renderAdRegion here, because a
          standing region would override Blot's per-campaign targeting. */}
      <BusinessContextSection
        business={business}
        onUpdate={brandKit.updateBusiness}
        suppressGapBanner
        serviceAreaField={<ServiceAreaField />}
        lockFor={(f, label) => lockPropsFor(brandKit, f, label)}
        onOpenField={setField}
      />
      <ProfileFieldDrawer
        field={field}
        value={field ? business?.[field] : ""}
        onSave={(f, text) => brandKit.updateBusiness({ ...business, [f]: text })}
        onClose={() => setField(null)}
      />
    </>
  );
}

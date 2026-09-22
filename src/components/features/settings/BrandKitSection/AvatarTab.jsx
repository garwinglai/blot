"use client";

import { TextArea, SectionHeader } from "@/components/ui";
import { ScrapeGapsBanner } from "../../brand/ScrapeGapsBanner";
import { PainPointsField, UseCasesField } from "../../brand/BrandFeedstockSection";

/**
 * Brand Kit → Avatar. WHO the ads are for: who they are, what hurts, and what
 * they actually use it for.
 *
 * Free-text feedstock, not demographic slots. Fixed slots ("Sarah, 34, yoga
 * instructor") produce the same generic ads for every brand.
 */
/**
 * @param {Object} [props.lockedStruggles] pre-signup only. When passed, the pain
 *   points and use cases are replaced by whatever this renders. /start walls
 *   them because they are Blot's conclusions about the buyer rather than
 *   restatements of the site. See leadStore.toPublicBrand.
 */
export default function AvatarTab({ brandKit, lockedStruggles = null, scrapeGaps = null }) {
  const business = brandKit.business;

  return (
    <>
      <ScrapeGapsBanner gaps={scrapeGaps} scope="avatar" />

      <div>
        <SectionHeader label="Who they are" />
        <TextArea
          value={business?.target_audience || ""}
          onChange={(e) =>
            brandKit.updateBusiness({ ...business, target_audience: e.target.value })
          }
          placeholder="Small business owners, busy professionals..."
          rows={3}
          resizable
        />
      </div>

      <div className="mt-8 pt-8 border-t border-silver/30">
        <h2 className="text-lg font-medium text-ink mb-4">What they struggle with</h2>
        {lockedStruggles || (
          <div className="space-y-6">
            <PainPointsField
              items={brandKit.painPoints}
              onChange={brandKit.updatePainPoints}
            />
            <UseCasesField
              items={brandKit.useCases}
              onChange={brandKit.updateUseCases}
            />
          </div>
        )}
      </div>
    </>
  );
}

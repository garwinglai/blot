"use client";

import { TextArea, SectionHeader } from "@/components/ui";
import { ScrapeGapsBanner } from "../../brand/ScrapeGapsBanner";
import { PainPointsField, UseCasesField } from "../../brand/BrandFeedstockSection";

/**
 * Brand Kit → Avatar. WHO the ads are for.
 *
 * Three questions, all of them already stored and previously split across two
 * tabs: who they are (was Business → Audience), what hurts, and what they
 * actually use it for (both were Voice → Your Buyer). Nothing new is persisted;
 * what changed is that the buyer has one home instead of being a subheading
 * under the voice settings.
 *
 * ⚠️ THESE ARE FEEDSTOCK, NOT A TEMPLATE. What makes an avatar produce generic
 * ads is fixed demographic slots ("Sarah, 34, yoga instructor") — every brand's
 * Sarah reads the same. So there are no slots: the fields take the owner's own
 * words, and the more specific the phrasing, the less an angle built on it is
 * something a competitor could run verbatim.
 */
/**
 * @param {Object} [props.lockedStruggles] pre-signup only. When passed, the pain
 *   points and use cases are replaced by whatever this renders. /start walls
 *   them because they are Blot's conclusions about the buyer rather than
 *   restatements of the site — see leadStore.toPublicBrand. Absent everywhere
 *   else, so the signed-in tab is untouched.
 */
export default function AvatarTab({ brandKit, lockedStruggles = null }) {
  const business = brandKit.business;

  return (
    <>
      <ScrapeGapsBanner brandKit={brandKit} scope="avatar" />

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

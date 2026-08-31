"use client";

import { ScrapeGapsBanner } from "../../brand/ScrapeGapsBanner";
import {
  BrandVoiceExamplesField,
  PositioningNotesField,
} from "../../brand/BrandFeedstockSection";
import { RestrictedTopicsField } from "../../brand/ComplianceSection";

/**
 * Brand Kit → Voice. How this brand SOUNDS, and what it will not say.
 *
 * ⚠️ IT USED TO ALSO HOLD "Your Buyer" (pain points, use cases). Those moved to
 * the Avatar tab: who an ad is FOR and how an ad TALKS are different questions,
 * and stacking them under one heading meant the buyer half was only ever found
 * by someone already looking for voice settings.
 */
export default function VoiceTab({ brandKit }) {
  return (
    <>
      <ScrapeGapsBanner brandKit={brandKit} scope="voice" />

      <div>
        <h2 className="text-lg font-medium text-ink mb-4">Your Voice</h2>
        <div className="space-y-6">
          <BrandVoiceExamplesField
            items={brandKit.brandVoiceExamples}
            onChange={brandKit.updateBrandVoiceExamples}
          />
          <PositioningNotesField
            value={brandKit.positioningNotes}
            onChange={brandKit.updatePositioningNotes}
          />
        </div>
      </div>

      <div className="mt-8 pt-8 border-t border-silver/30">
        <h2 className="text-lg font-medium text-ink mb-4">Off-limits</h2>
        <RestrictedTopicsField
          items={brandKit.restrictedTopics}
          onChange={brandKit.updateRestrictedTopics}
        />
      </div>
    </>
  );
}

"use client";

import { ScrapeGapsBanner } from "../../brand/ScrapeGapsBanner";
import {
  BrandVoiceExamplesField,
  PositioningNotesField,
} from "../../brand/BrandFeedstockSection";
import { RestrictedTopicsField } from "../../brand/ComplianceSection";
import { lockPropsFor } from "../../brand/LockToggle";

/**
 * Brand Kit → Voice. How this brand SOUNDS, and what it will not say. Voice examples and
 * positioning can be locked against a re-import; restricted topics are never scanned.
 */
export default function VoiceTab({ brandKit, scrapeGaps = null }) {
  return (
    <>
      <ScrapeGapsBanner gaps={scrapeGaps} scope="voice" />

      <div>
        <h2 className="text-lg font-medium text-ink mb-4">Your Voice</h2>
        <div className="space-y-6">
          <BrandVoiceExamplesField
            items={brandKit.brandVoiceExamples}
            onChange={brandKit.updateBrandVoiceExamples}
            lock={lockPropsFor(brandKit, "brand_voice_examples", "Voice examples")}
          />
          <PositioningNotesField
            value={brandKit.positioningNotes}
            onChange={brandKit.updatePositioningNotes}
            lock={lockPropsFor(brandKit, "positioning_notes", "Positioning")}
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

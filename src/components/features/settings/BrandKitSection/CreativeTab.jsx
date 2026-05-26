"use client";

import { ScrapeGapsBanner } from "../../brand/ScrapeGapsBanner";
import {
  BrandVoiceExamplesField,
  PositioningNotesField,
  PainPointsField,
  UseCasesField,
} from "../../brand/BrandFeedstockSection";
import { RestrictedTopicsField } from "../../brand/ComplianceSection";

export default function CreativeTab({ brandKit }) {
  return (
    <>
      <ScrapeGapsBanner brandKit={brandKit} scope="creative" />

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
        <h2 className="text-lg font-medium text-ink mb-4">Your Buyer</h2>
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

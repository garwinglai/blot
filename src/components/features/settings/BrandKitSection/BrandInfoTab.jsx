"use client";

import dynamic from "next/dynamic";

const Skel = ({ rows = 3 }) => (
  <div className="space-y-2">
    {Array.from({ length: rows }).map((_, i) => (
      <div
        key={i}
        className="h-3 bg-silver/40 rounded animate-pulse"
        style={{ width: `${90 - i * 12}%` }}
      />
    ))}
  </div>
);

const BusinessContextSection = dynamic(
  () => import("../../brand/BusinessContextSection").then((m) => m.BusinessContextSection),
  { loading: () => <Skel rows={4} /> }
);
const LogoSection = dynamic(
  () => import("../../brand/LogoSection").then((m) => m.LogoSection),
  {
    loading: () => (
      <div className="bg-silver/30 rounded-md w-full h-24 animate-pulse" />
    ),
  }
);
const MessagingSection = dynamic(
  () => import("../../brand/MessagingSection").then((m) => m.MessagingSection),
  { loading: () => <Skel rows={3} /> }
);
const BrandFeedstockSection = dynamic(
  () =>
    import("../../brand/BrandFeedstockSection").then((m) => m.BrandFeedstockSection),
  { loading: () => <Skel rows={6} /> }
);

export default function BrandInfoTab({ brandKit }) {
  return (
    <>
      <BusinessContextSection business={brandKit.business} onUpdate={brandKit.updateBusiness} />
      <div className="mt-8 pt-6 border-t border-silver/30">
        <h3 className="text-sm font-medium text-ink mb-3">Your Logo</h3>
        <LogoSection />
      </div>
      <div className="mt-8 pt-6 border-t border-silver/30">
        <MessagingSection wordsToAvoid={brandKit.wordsToAvoid} onUpdateWordsToAvoid={brandKit.updateWordsToAvoid} />
      </div>
      <div className="mt-8 pt-6 border-t border-silver/30">
        <BrandFeedstockSection
          painPoints={brandKit.painPoints}
          useCases={brandKit.useCases}
          brandStory={brandKit.brandStory}
          positioningNotes={brandKit.positioningNotes}
          restrictedTopics={brandKit.restrictedTopics}
          brandVoiceExamples={brandKit.brandVoiceExamples}
          onUpdatePainPoints={brandKit.updatePainPoints}
          onUpdateUseCases={brandKit.updateUseCases}
          onUpdateBrandStory={brandKit.updateBrandStory}
          onUpdatePositioningNotes={brandKit.updatePositioningNotes}
          onUpdateRestrictedTopics={brandKit.updateRestrictedTopics}
          onUpdateBrandVoiceExamples={brandKit.updateBrandVoiceExamples}
        />
      </div>
    </>
  );
}

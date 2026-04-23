"use client";

import dynamic from "next/dynamic";

const BusinessContextSection = dynamic(
  () => import("@/components/features/brand/BusinessContextSection").then((m) => m.BusinessContextSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);
const LogoSection = dynamic(
  () => import("@/components/features/brand/LogoSection").then((m) => m.LogoSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);
const ProductImagesSection = dynamic(
  () => import("@/components/features/brand/ProductImagesSection").then((m) => m.ProductImagesSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);
const BrandColorsSection = dynamic(
  () => import("@/components/features/brand/BrandColorsSection").then((m) => m.BrandColorsSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);
const TypographySection = dynamic(
  () => import("@/components/features/brand/TypographySection").then((m) => m.TypographySection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);
const BrandVoiceSection = dynamic(
  () => import("@/components/features/brand/BrandVoiceSection").then((m) => m.BrandVoiceSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);
const MessagingSection = dynamic(
  () => import("@/components/features/brand/MessagingSection").then((m) => m.MessagingSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);

export default function BrandReviewContent({
  brandKit,
  isGapFilling = false,
  needsIndustryConfirm = false,
  industryConfirmed = false,
  onIndustryConfirmedChange,
  missingFields,
}) {
  return (
    <div className="space-y-8 text-left">
      <BusinessContextSection
        business={brandKit.business}
        onUpdate={brandKit.updateBusiness}
        isGapFilling={isGapFilling}
        needsIndustryConfirm={needsIndustryConfirm}
        industryConfirmed={industryConfirmed}
        onIndustryConfirmedChange={onIndustryConfirmedChange}
        missingFields={missingFields}
      />

      <div className="border-t border-silver/30 pt-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div>
            <h3 className="text-sm font-medium text-ink mb-3">Your Logo</h3>
            <LogoSection hideAssetLink />
          </div>
          <div>
            <h3 className="text-sm font-medium text-ink mb-3">Your Images</h3>
            <ProductImagesSection hideAssetLink />
          </div>
        </div>
      </div>

      <div className="border-t border-silver/30 pt-6">
        <h3 className="text-sm font-medium text-ink mb-3">Your Colours</h3>
        <BrandColorsSection colors={brandKit.colors} onUpdate={brandKit.updateColors} />
      </div>

      <div className="border-t border-silver/30 pt-6">
        <h3 className="text-sm font-medium text-ink mb-3">Your Typography</h3>
        <TypographySection selected={brandKit.typography} onUpdate={brandKit.updateTypography} />
      </div>

      <div className="border-t border-silver/30 pt-6">
        <h3 className="text-sm font-medium text-ink mb-3">Your Voice</h3>
        <BrandVoiceSection selected={brandKit.voice} onUpdate={brandKit.updateVoice} />
      </div>

      <div className="border-t border-silver/30 pt-6">
        <MessagingSection wordsToAvoid={brandKit.wordsToAvoid} onUpdateWordsToAvoid={brandKit.updateWordsToAvoid} />
      </div>

      {brandKit.saveStatus && (
        <div className="text-center text-sm text-slate/60">
          {brandKit.saveStatus === "saving" && "Saving..."}
          {brandKit.saveStatus === "saved" && "Saved"}
          {brandKit.saveStatus === "error" && "Error saving"}
        </div>
      )}
    </div>
  );
}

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
/**
 * ⚠️ THE ONE SECTION THAT IS PURELY A RECEIPT. Everything else on this screen asks the
 * owner to check or correct something Blot inferred. This one just shows them what it
 * FOUND — the pictures pulled off their own site, which used to be discarded silently
 * and are now saved to their library. Without it the work is invisible and the library
 * looks empty on day one.
 */
const ImagesSection = dynamic(
  () => import("@/components/features/brand/ImagesSection").then((m) => m.ImagesSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);

export default function BrandReviewContent({
  brandKit,
  isGapFilling = false,
  needsIndustryConfirm = false,
  industryConfirmed = false,
  onIndustryConfirmedChange,
  missingFields,
  // No website was analyzed (user skipped the URL at step 1), so there is no
  // logo, palette, typography or voice to review — every section below would
  // render empty and read as work the user has to do before finishing. Show
  // name + industry and let them into the product. Everything here stays
  // available in Settings → Brand Kit.
  essentialsOnly = false,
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
        essentialsOnly={essentialsOnly}
      />

      {!essentialsOnly && (
      <>
      <div className="border-t border-silver/30 pt-6">
        <h3 className="text-sm font-medium text-ink mb-3">Your Logo</h3>
        <LogoSection hideAssetLink />
      </div>

      {/* Straight after the logo: both answer "what did you find of mine". */}
      <div className="border-t border-silver/30 pt-6">
        <h3 className="text-sm font-medium text-ink mb-3">Your Images</h3>
        <ImagesSection compact />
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
      </>
      )}

      {brandKit.saveStatus && (
        <div className="text-center text-sm text-slate">
          {brandKit.saveStatus === "saving" && "Saving..."}
          {brandKit.saveStatus === "saved" && "Saved"}
          {brandKit.saveStatus === "error" && "Error saving"}
        </div>
      )}
    </div>
  );
}

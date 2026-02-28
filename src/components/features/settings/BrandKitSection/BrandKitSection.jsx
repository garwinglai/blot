"use client";

import dynamic from "next/dynamic";
import { GradientTile } from "@/components/ui";
import { useBrandKit } from "@/hooks";
import { ImportHero } from "../../brand/ImportHero";
import { useImportBrand } from "../../brand/BrandKitPage/useImportBrand";

const BusinessContextSection = dynamic(
  () => import("../../brand/BusinessContextSection").then((m) => m.BusinessContextSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);
const BrandColorsSection = dynamic(
  () => import("../../brand/BrandColorsSection").then((m) => m.BrandColorsSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);
const TypographySection = dynamic(
  () => import("../../brand/TypographySection").then((m) => m.TypographySection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);
const BrandVoiceSection = dynamic(
  () => import("../../brand/BrandVoiceSection").then((m) => m.BrandVoiceSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);
const MessagingSection = dynamic(
  () => import("../../brand/MessagingSection").then((m) => m.MessagingSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);
const LogoSection = dynamic(
  () => import("../../brand/LogoSection").then((m) => m.LogoSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);
const ProductImagesSection = dynamic(
  () => import("../../brand/ProductImagesSection").then((m) => m.ProductImagesSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);

export function BrandKitSection() {
  const brandKit = useBrandKit();
  const { handleImport, isImporting, importError, progress, clearError } = useImportBrand(brandKit);

  const hasExistingData = Boolean(
    brandKit.business?.business_name ||
    brandKit.colors?.primary?.[0]?.hex ||
    brandKit.colors?.secondary?.[0]?.hex
  );

  if (brandKit.loading) {
    return <p className="text-slate py-8">Loading...</p>;
  }

  if (brandKit.error) {
    return <p className="text-red-500 py-8">Failed to load brand kit.</p>;
  }

  return (
    <div className="pb-12">
      <ImportHero onImport={handleImport} isLoading={isImporting} hasExistingData={hasExistingData} error={importError} onClearError={clearError} progress={progress} />

      <div className="space-y-6 mt-6">
        <GradientTile className="p-6">
          <h2 className="text-lg font-medium text-ink mb-4">Your Business</h2>
          <BusinessContextSection business={brandKit.business} onUpdate={brandKit.updateBusiness} />
          <div className="mt-8 pt-6 border-t border-silver/30">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <div>
                <h3 className="text-sm font-medium text-ink mb-3">Your Logo</h3>
                <LogoSection />
              </div>
              <div>
                <h3 className="text-sm font-medium text-ink mb-3">Your Images</h3>
                <ProductImagesSection />
              </div>
            </div>
          </div>
          <div className="mt-8 pt-6 border-t border-silver/30">
            <MessagingSection wordsToAvoid={brandKit.wordsToAvoid} onUpdateWordsToAvoid={brandKit.updateWordsToAvoid} />
          </div>
        </GradientTile>

        <GradientTile className="p-6">
          <h2 className="text-lg font-medium text-ink mb-4">Your Colours</h2>
          <BrandColorsSection colors={brandKit.colors} onUpdate={brandKit.updateColors} />
        </GradientTile>

        <GradientTile className="p-6">
          <h2 className="text-lg font-medium text-ink mb-4">Your Typography</h2>
          <TypographySection selected={brandKit.typography} onUpdate={brandKit.updateTypography} />
        </GradientTile>

        <GradientTile className="p-6">
          <h2 className="text-lg font-medium text-ink mb-4">Your Voice</h2>
          <BrandVoiceSection selected={brandKit.voice} onUpdate={brandKit.updateVoice} />
        </GradientTile>
      </div>

      <div className="mt-6 text-center text-sm text-slate/60">
        {brandKit.saveStatus === "saving" && "Saving..."}
        {brandKit.saveStatus === "saved" && "Saved"}
        {brandKit.saveStatus === "error" && "Error saving"}
      </div>
    </div>
  );
}

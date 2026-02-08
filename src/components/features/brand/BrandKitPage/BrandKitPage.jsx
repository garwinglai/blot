"use client";

import dynamic from "next/dynamic";
import { PageTransition, ErrorMessage, GradientTile } from "@/components/ui";
import { useBrandKit } from "@/hooks";
import { ImportHero } from "../ImportHero";
import { useImportBrand } from "./useImportBrand";

// Lazy load section content
const BusinessContextSection = dynamic(
  () => import("../BusinessContextSection").then((m) => m.BusinessContextSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);
const BrandColorsSection = dynamic(
  () => import("../BrandColorsSection").then((m) => m.BrandColorsSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);
const TypographySection = dynamic(
  () => import("../TypographySection").then((m) => m.TypographySection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);
const BrandVoiceSection = dynamic(
  () => import("../BrandVoiceSection").then((m) => m.BrandVoiceSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);
const MessagingSection = dynamic(
  () => import("../MessagingSection").then((m) => m.MessagingSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);
const LogoSection = dynamic(
  () => import("../LogoSection").then((m) => m.LogoSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);
const ProductImagesSection = dynamic(
  () => import("../ProductImagesSection").then((m) => m.ProductImagesSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);

export default function BrandKitPage() {
  const brandKit = useBrandKit();
  const { handleImport, isImporting, importError, progress, clearError } = useImportBrand(brandKit);

  // Check if brand kit has existing data (business name or colors set)
  const hasExistingData = Boolean(
    brandKit.business?.business_name ||
    brandKit.colors?.primary?.[0]?.hex ||
    brandKit.colors?.secondary?.[0]?.hex
  );

  if (brandKit.loading) {
    return (
      <PageTransition>
        <div className="max-w-4xl mx-auto px-4 pt-24 pb-12">
          <p className="text-slate">Loading...</p>
        </div>
      </PageTransition>
    );
  }

  if (brandKit.error) {
    return (
      <PageTransition>
        <div className="max-w-4xl mx-auto px-4 pt-24 pb-12">
          <ErrorMessage message="Failed to load brand kit." />
        </div>
      </PageTransition>
    );
  }

  return (
    <PageTransition>
      <div className="max-w-4xl mx-auto px-4 pt-24 pb-12">
        {/* Header */}
        <header className="mb-6">
          <h1 className="text-2xl font-semibold text-ink">Brand Kit</h1>
          <p className="text-slate mt-1">The foundation for all your marketing</p>
        </header>

        {/* Import Hero - Primary action */}
        <ImportHero onImport={handleImport} isLoading={isImporting} hasExistingData={hasExistingData} error={importError} onClearError={clearError} progress={progress} />

        {/* Continuous scroll sections */}
        <div className="space-y-6 mt-6">
          {/* Business Context + Messaging */}
          <GradientTile className="p-6">
            <h2 className="text-lg font-medium text-ink mb-4">Your Business</h2>
            <BusinessContextSection
              business={brandKit.business}
              onUpdate={brandKit.updateBusiness}
            />
            <div className="mt-8 pt-6 border-t border-silver/30">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                {/* Logo Section */}
                <div>
                  <h3 className="text-sm font-medium text-ink mb-3">Your Logo</h3>
                  <LogoSection />
                </div>
                {/* Product Images Section */}
                <div>
                  <h3 className="text-sm font-medium text-ink mb-3">Your Images</h3>
                  <ProductImagesSection />
                </div>
              </div>
            </div>
            <div className="mt-8 pt-6 border-t border-silver/30">
              <MessagingSection
                wordsToAvoid={brandKit.wordsToAvoid}
                onUpdateWordsToAvoid={brandKit.updateWordsToAvoid}
              />
            </div>
          </GradientTile>

          {/* Colours */}
          <GradientTile className="p-6">
            <h2 className="text-lg font-medium text-ink mb-4">Your Colours</h2>
            <BrandColorsSection
              colors={brandKit.colors}
              onUpdate={brandKit.updateColors}
            />
          </GradientTile>

          {/* Typography */}
          <GradientTile className="p-6">
            <h2 className="text-lg font-medium text-ink mb-4">Your Typography</h2>
            <TypographySection
              selected={brandKit.typography}
              onUpdate={brandKit.updateTypography}
            />
          </GradientTile>

          {/* Voice */}
          <GradientTile className="p-6">
            <h2 className="text-lg font-medium text-ink mb-4">Your Voice</h2>
            <BrandVoiceSection
              selected={brandKit.voice}
              onUpdate={brandKit.updateVoice}
            />
          </GradientTile>
        </div>

        {/* Save status at bottom */}
        <div className="mt-6 text-center text-sm text-slate/60">
          {brandKit.saveStatus === "saving" && "Saving..."}
          {brandKit.saveStatus === "saved" && "Saved"}
          {brandKit.saveStatus === "error" && "Error saving"}
        </div>
      </div>
    </PageTransition>
  );
}

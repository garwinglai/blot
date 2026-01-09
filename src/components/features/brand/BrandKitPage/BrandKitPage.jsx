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

export default function BrandKitPage() {
  const brandKit = useBrandKit();
  const { handleImport, isImporting } = useImportBrand(brandKit);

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
        {/* Header with save status */}
        <header className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-ink">Brand Kit</h1>
            <p className="text-slate mt-1">The foundation for all your marketing</p>
          </div>
          <span className="text-sm text-slate/60">
            {brandKit.saveStatus === "saving" && "Saving..."}
            {brandKit.saveStatus === "saved" && "Saved"}
            {brandKit.saveStatus === "error" && "Error saving"}
          </span>
        </header>

        {/* Import Hero - Primary action */}
        <ImportHero onImport={handleImport} isLoading={isImporting} />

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
              <MessagingSection
                tagline={brandKit.tagline}
                valueProps={brandKit.valueProps}
                wordsToAvoid={brandKit.wordsToAvoid}
                onUpdateTagline={brandKit.updateTagline}
                onUpdateValueProps={brandKit.updateValueProps}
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
      </div>
    </PageTransition>
  );
}

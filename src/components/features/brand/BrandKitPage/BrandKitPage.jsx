"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { PageTransition, ErrorMessage } from "@/components/ui";
import { useBrandKit } from "@/hooks";
import { ImportHero } from "../ImportHero";
import SectionCard from "./SectionCard";
import SectionContent from "./SectionContent";
import { useSectionStatus } from "./useSectionStatus";
import { useImportBrand } from "./useImportBrand";

// Lazy load section content (Next.js requires object literal for dynamic options)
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
const VisualStyleSection = dynamic(
  () => import("../VisualStyleSection").then((m) => m.VisualStyleSection),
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
  const [expandedSection, setExpandedSection] = useState(null);
  const brandKit = useBrandKit();
  const { handleImport, isImporting } = useImportBrand(brandKit);
  const status = useSectionStatus(brandKit);

  const toggleSection = (section) => {
    setExpandedSection(expandedSection === section ? null : section);
  };

  if (brandKit.loading) {
    return (
      <PageTransition>
        <div className="max-w-2xl mx-auto px-4 pt-24 pb-12">
          <p className="text-slate">Loading...</p>
        </div>
      </PageTransition>
    );
  }

  if (brandKit.error) {
    return (
      <PageTransition>
        <div className="max-w-2xl mx-auto px-4 pt-24 pb-12">
          <ErrorMessage message="Failed to load brand kit." />
        </div>
      </PageTransition>
    );
  }

  return (
    <PageTransition>
      <div className="max-w-5xl mx-auto px-4 pt-24 pb-12">
        {/* Header */}
        <header className="mb-8">
          <h1 className="text-2xl font-semibold text-ink">Brand Kit</h1>
          <p className="text-slate mt-1">The foundation for all your marketing</p>
        </header>

        {/* Import Hero */}
        <ImportHero onImport={handleImport} isLoading={isImporting} />

        {/* Section Cards */}
        <div className="flex gap-3 mb-4">
          <SectionCard
            label="Business"
            status={status.business}
            isExpanded={expandedSection === "business"}
            onClick={() => toggleSection("business")}
          />
          <SectionCard
            label="Visual"
            status={status.visual}
            isExpanded={expandedSection === "visual"}
            onClick={() => toggleSection("visual")}
          />
          <SectionCard
            label="Voice"
            status={status.voice}
            isExpanded={expandedSection === "voice"}
            onClick={() => toggleSection("voice")}
          />
        </div>

        {/* Expanded Content - Business (2-column: name+description | industry+audience) */}
        <SectionContent isExpanded={expandedSection === "business"}>
          <BusinessContextSection
            business={brandKit.business}
            onUpdate={brandKit.updateBusiness}
          />
        </SectionContent>

        {/* Expanded Content - Visual (2-column: colors | typography+style) */}
        <SectionContent isExpanded={expandedSection === "visual"}>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div>
              <BrandColorsSection
                colors={brandKit.colors}
                onUpdate={brandKit.updateColors}
              />
            </div>
            <div className="space-y-8">
              <TypographySection
                selected={brandKit.typography}
                onUpdate={brandKit.updateTypography}
              />
              <VisualStyleSection
                selected={brandKit.visualStyleTags}
                onUpdate={brandKit.updateVisualStyleTags}
              />
            </div>
          </div>
        </SectionContent>

        {/* Expanded Content - Voice (2-column: spectrums | messaging) */}
        <SectionContent isExpanded={expandedSection === "voice"}>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div>
              <BrandVoiceSection
                selected={brandKit.voice}
                onUpdate={brandKit.updateVoice}
              />
            </div>
            <div>
              <MessagingSection
                tagline={brandKit.tagline}
                valueProps={brandKit.valueProps}
                wordsToAvoid={brandKit.wordsToAvoid}
                onUpdateTagline={brandKit.updateTagline}
                onUpdateValueProps={brandKit.updateValueProps}
                onUpdateWordsToAvoid={brandKit.updateWordsToAvoid}
              />
            </div>
          </div>
        </SectionContent>

        {/* Save Status */}
        <div className="pt-6 border-t border-silver/30 mt-8">
          <p className="text-sm text-slate/60">
            {brandKit.saveStatus === "saving" && "Saving..."}
            {brandKit.saveStatus === "saved" && "Saved"}
            {brandKit.saveStatus === "error" && (
              <ErrorMessage message="Failed to save" />
            )}
          </p>
        </div>
      </div>
    </PageTransition>
  );
}

"use client";

import BackdashPageContainer from "@/components/layout/BackdashPageContainer";
import PageHeader from "@/components/ui/PageHeader";
import BrandColorsSection from "@/components/branding/BrandColorsSection";
import BrandGuidelinesSection from "@/components/branding/BrandGuidelinesSection";
import { useBranding } from "@/hooks/useBranding";

const INFO_ITEMS = [
  { label: "Brand colours", text: "Lumi will prioritise using your brand colours in all campaigns." },
  { label: "Brand guidelines", text: "your brand guidelines will help curate Lumi's focus on your campaigns." },
  { label: "Always evolving", text: "update your branding anytime to keep Lumi aligned with your vision." },
];

export default function BrandingPage() {
  const {
    brandColors,
    guidelines,
    handleAddColor,
    handleEditColor,
    handleDeleteColor,
    handleGuidelineChange,
  } = useBranding();

  return (
    <BackdashPageContainer>
      <PageHeader
        title="Branding"
        subtitle="Manage brand colours, visual identity, or anything else you'd like Lumi to always remember."
        infoItems={INFO_ITEMS}
      />

      <BrandColorsSection
        colors={brandColors}
        onAddColor={handleAddColor}
        onEditColor={handleEditColor}
        onDeleteColor={handleDeleteColor}
      />

      <BrandGuidelinesSection
        guidelines={guidelines}
        onGuidelineChange={handleGuidelineChange}
      />
    </BackdashPageContainer>
  );
}

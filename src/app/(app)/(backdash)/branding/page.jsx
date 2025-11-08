"use client";

import { useState } from "react";
import BackdashPageContainer from "@/components/layout/BackdashPageContainer";
import PageHeader from "@/components/ui/PageHeader";
import BrandColorsSection from "@/components/branding/BrandColorsSection";
import BrandGuidelinesSection from "@/components/branding/BrandGuidelinesSection";
import AutoResizeTextarea from "@/components/ui/AutoResizeTextarea";
import { useBranding } from "@/hooks/useBranding";
import { useBusinessData } from "@/hooks/useBusinessData";

const INFO_ITEMS = [
  {
    label: "Brand colours",
    text: "Lumi will prioritise using your brand colours in all campaigns.",
  },
  {
    label: "Brand guidelines",
    text: "your brand guidelines will help curate Lumi&apos;s focus on your campaigns.",
  },
  {
    label: "Always evolving",
    text: "update your branding anytime to keep Lumi aligned with your vision.",
  },
];

export default function BrandingPage() {
  // Business data and logic
  const {
    businessData,
    brandingData,
    isLoading,
    isSaving,
    updateBusinessInfo,
    updateBrandingInfo,
    saveAllData,
  } = useBusinessData();

  // Styling logic (colors only)
  const { brandColors, handleAddColor, handleEditColor, handleDeleteColor } =
    useBranding();

  const [saveMessage, setSaveMessage] = useState("");

  const handleSave = async () => {
    const result = await saveAllData();
    if (result?.success) {
      setSaveMessage("Saved successfully!");
      setTimeout(() => setSaveMessage(""), 3000);
    } else {
      setSaveMessage("Error saving. Please try again.");
      setTimeout(() => setSaveMessage(""), 3000);
    }
  };

  if (isLoading) {
    return (
      <BackdashPageContainer>
        <div className="flex items-center justify-center py-20">
          <div className="text-neutral-dark">Loading branding data...</div>
        </div>
      </BackdashPageContainer>
    );
  }

  return (
    <BackdashPageContainer>
      <PageHeader
        title="Branding"
        subtitle="Manage business info, brand colours, and guidelines that Lumi will use to create your campaigns."
        infoItems={INFO_ITEMS}
      />

      {/* Business Info Section */}
      <div className="mb-12 max-w-5xl">
        <div className="mb-4">
          <h2 className="text-xl font-light text-bg-dark">Business info</h2>
        </div>
        <div className="rounded-2xl border-2 border-neutral-dark/30 p-6">
          <div className="space-y-6">
            <AutoResizeTextarea
              label="Business name"
              value={businessData.name}
              onChange={(e) => updateBusinessInfo("name", e.target.value)}
              placeholder="Enter your business name..."
            />
            <AutoResizeTextarea
              label="Business description"
              value={businessData.description}
              onChange={(e) =>
                updateBusinessInfo("description", e.target.value)
              }
              placeholder="What does your business do?..."
            />
            <AutoResizeTextarea
              label="Business location"
              value={businessData.location}
              onChange={(e) => updateBusinessInfo("location", e.target.value)}
              placeholder="Physical address or &apos;online business&apos;..."
            />
          </div>
        </div>
      </div>

      {/* Brand Colors Section */}
      <BrandColorsSection
        colors={brandColors}
        onAddColor={handleAddColor}
        onEditColor={handleEditColor}
        onDeleteColor={handleDeleteColor}
      />

      {/* Brand Guidelines Section */}
      <BrandGuidelinesSection
        guidelines={{
          targetAudience: brandingData.targetDemographics,
          targetLocations: brandingData.targetLocations,
          keyMessaging: brandingData.valueProposition,
        }}
        onGuidelineChange={(field, value) => {
          // Map field names to branding data structure
          const fieldMap = {
            targetAudience: "targetDemographics",
            targetLocations: "targetLocations",
            keyMessaging: "valueProposition",
          };
          updateBrandingInfo(fieldMap[field], value);
        }}
      />

      {/* Save Button */}
      <div className="max-w-5xl mt-8 flex items-center gap-4">
        <button
          onClick={handleSave}
          disabled={isSaving}
          className="px-8 py-3 bg-bg-dark text-white rounded-full hover:bg-bg-dark/90 transition-all duration-300 shadow-sm hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed font-light"
        >
          {isSaving ? "Saving..." : "Save changes"}
        </button>
        {saveMessage && (
          <span
            className={`text-sm ${
              saveMessage.includes("Error")
                ? "text-red-600"
                : "text-green-600"
            }`}
          >
            {saveMessage}
          </span>
        )}
      </div>
    </BackdashPageContainer>
  );
}

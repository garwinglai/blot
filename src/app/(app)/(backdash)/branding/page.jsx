"use client";

import BackdashPageContainer from "@/components/layout/BackdashPageContainer";
import PageHeader from "@/components/ui/PageHeader";
import BusinessInfoSection from "@/components/branding/BusinessInfoSection";
import BrandColorsSection from "@/components/branding/BrandColorsSection";
import BrandGuidelinesSection from "@/components/branding/BrandGuidelinesSection";
import SaveSection from "@/components/branding/SaveSection";
import ColorPickerModal from "@/components/branding/ColorPickerModal";
import LeaveWarningModal from "@/components/branding/LeaveWarningModal";
import { useBrandingPage } from "@/hooks/useBrandingPage";

const INFO_ITEMS = [
  {
    label: "Brand colours",
    text: "Lumi will prioritise using your brand colours in all campaigns.",
  },
  {
    label: "Brand guidelines",
    text: "your brand guidelines will help curate Lumi's focus on your campaigns.",
  },
  {
    label: "Always evolving",
    text: "update your branding anytime to keep Lumi aligned with your vision.",
  },
];

export default function BrandingPage() {
  const {
    businessData,
    brandingData,
    isLoading,
    isSaving,
    saveMessage,
    hasUnsavedChanges,
    showLeaveWarning,
    isModalOpen,
    editingColor,
    handleBusinessInfoChange,
    handleBrandingInfoChange,
    handleSave,
    handleAddColor,
    handleEditColor,
    handleColorSave,
    handleColorDelete,
    handleCloseModal,
    handleSaveAndLeaveToUrl,
    handleLeaveWithoutSaving,
  } = useBrandingPage();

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

      <BusinessInfoSection
        businessData={businessData}
        onChange={handleBusinessInfoChange}
      />

      <BrandColorsSection
        colors={brandingData.colors}
        onAddColor={handleAddColor}
        onEditColor={handleEditColor}
        onDeleteColor={handleColorDelete}
      />

      <BrandGuidelinesSection
        guidelines={{
          targetAudience: brandingData.targetDemographics,
          targetLocations: brandingData.targetLocations,
          keyMessaging: brandingData.valueProposition,
        }}
        onGuidelineChange={(field, value) => {
          const fieldMap = {
            targetAudience: "targetDemographics",
            targetLocations: "targetLocations",
            keyMessaging: "valueProposition",
          };
          handleBrandingInfoChange(fieldMap[field], value);
        }}
      />

      <SaveSection
        hasUnsavedChanges={hasUnsavedChanges}
        isSaving={isSaving}
        saveMessage={saveMessage}
        onSave={handleSave}
      />

      <ColorPickerModal
        isOpen={isModalOpen}
        onClose={handleCloseModal}
        onSave={handleColorSave}
        existingColor={editingColor}
      />

      <LeaveWarningModal
        isOpen={showLeaveWarning}
        isSaving={isSaving}
        onSave={handleSaveAndLeaveToUrl}
        onLeave={handleLeaveWithoutSaving}
      />
    </BackdashPageContainer>
  );
}

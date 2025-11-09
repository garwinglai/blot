"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import BackdashPageContainer from "@/components/layout/BackdashPageContainer";
import PageHeader from "@/components/ui/PageHeader";
import BrandColorsSection from "@/components/branding/BrandColorsSection";
import BrandGuidelinesSection from "@/components/branding/BrandGuidelinesSection";
import ColorPickerModal from "@/components/branding/ColorPickerModal";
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
  const router = useRouter();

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

  // Styling logic (colors only) - pass data and functions to avoid duplicate state
  const {
    isModalOpen,
    editingColor,
    handleAddColor,
    handleEditColor,
    handleSaveColor,
    handleDeleteColor,
    handleCloseModal,
  } = useBranding(brandingData.colors, updateBrandingInfo);

  const [saveMessage, setSaveMessage] = useState("");
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [showLeaveWarning, setShowLeaveWarning] = useState(false);

  // Track unsaved changes
  const handleDataChange = (updateFn, ...args) => {
    updateFn(...args);
    setHasUnsavedChanges(true);
  };

  const handleSave = async () => {
    const result = await saveAllData();
    if (result?.success) {
      setSaveMessage("Saved successfully!");
      setHasUnsavedChanges(false);
      setTimeout(() => setSaveMessage(""), 3000);
    } else {
      setSaveMessage("Error saving. Please try again.");
      setTimeout(() => setSaveMessage(""), 3000);
    }
  };

  const handleLeaveWithoutSaving = () => {
    setHasUnsavedChanges(false);
    setShowLeaveWarning(false);
    if (window.pendingNavigation) {
      window.location.href = window.pendingNavigation;
      window.pendingNavigation = null;
    } else {
      window.history.back();
    }
  };

  const handleSaveAndLeaveToUrl = async () => {
    const result = await saveAllData();
    if (result?.success) {
      setHasUnsavedChanges(false);
      setShowLeaveWarning(false);
      if (window.pendingNavigation) {
        window.location.href = window.pendingNavigation;
        window.pendingNavigation = null;
      } else {
        window.history.back();
      }
    }
  };

  // Warn about unsaved changes when leaving the page
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = "";
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [hasUnsavedChanges]);

  // Intercept browser back button
  useEffect(() => {
    const handlePopState = (e) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        window.history.pushState(null, "", window.location.href);
        setShowLeaveWarning(true);
      }
    };

    if (hasUnsavedChanges) {
      window.history.pushState(null, "", window.location.href);
      window.addEventListener("popstate", handlePopState);
    }

    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, [hasUnsavedChanges]);

  // Intercept navigation link clicks
  useEffect(() => {
    const handleLinkClick = (e) => {
      if (!hasUnsavedChanges) return;

      // Check if this is a navigation link
      const target = e.target.closest("a");
      if (!target) return;

      const href = target.getAttribute("href");
      if (!href || href.startsWith("#")) return;

      // Prevent default navigation
      e.preventDefault();
      e.stopPropagation();

      // Store the intended destination
      window.pendingNavigation = href;

      // Show warning modal
      setShowLeaveWarning(true);
    };

    document.addEventListener("click", handleLinkClick, true);

    return () => {
      document.removeEventListener("click", handleLinkClick, true);
    };
  }, [hasUnsavedChanges]);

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
              onChange={(e) => {
                updateBusinessInfo("name", e.target.value);
                setHasUnsavedChanges(true);
              }}
              placeholder="Enter your business name..."
            />
            <AutoResizeTextarea
              label="Business description"
              value={businessData.description}
              onChange={(e) => {
                updateBusinessInfo("description", e.target.value);
                setHasUnsavedChanges(true);
              }}
              placeholder="What does your business do?..."
            />
            <AutoResizeTextarea
              label="Business location"
              value={businessData.location}
              onChange={(e) => {
                updateBusinessInfo("location", e.target.value);
                setHasUnsavedChanges(true);
              }}
              placeholder="Physical address or &apos;online business&apos;..."
            />
          </div>
        </div>
      </div>

      {/* Brand Colors Section */}
      <BrandColorsSection
        colors={brandingData.colors}
        onAddColor={handleAddColor}
        onEditColor={handleEditColor}
        onDeleteColor={(color) => {
          handleDeleteColor(color);
          setHasUnsavedChanges(true);
        }}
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
          setHasUnsavedChanges(true);
        }}
      />

      {/* Save Button */}
      <div className="max-w-5xl mt-8">
        {hasUnsavedChanges && !saveMessage && (
          <div className="mb-3 text-sm text-brand-red">
            <span>You have unsaved changes</span>
          </div>
        )}
        <div className="flex items-center gap-4">
          <button
            onClick={handleSave}
            disabled={isSaving}
            className={`px-8 py-3 rounded-lg transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed font-light ${
              hasUnsavedChanges
                ? "bg-bg-dark text-white hover:bg-bg-dark/90"
                : "border-2 border-neutral-dark/30 text-neutral-dark hover:bg-neutral-light/10"
            }`}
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
      </div>

      {/* Color Picker Modal */}
      <ColorPickerModal
        isOpen={isModalOpen}
        onClose={handleCloseModal}
        onSave={(colorData) => {
          handleSaveColor(colorData);
          setHasUnsavedChanges(true);
        }}
        existingColor={editingColor}
      />

      {/* Leave Warning Modal */}
      {showLeaveWarning && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 animate-[fadeIn_0.2s_ease-out]">
            <h3 className="text-xl font-medium text-bg-dark mb-3">
              Unsaved changes
            </h3>
            <p className="text-sm text-neutral-dark mb-6">
              You have unsaved changes. Would you like to save before leaving?
            </p>
            <div className="flex gap-3">
              <button
                onClick={handleSaveAndLeaveToUrl}
                disabled={isSaving}
                className="flex-1 px-4 py-2.5 bg-bg-dark text-white rounded-lg hover:bg-bg-dark/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-light"
              >
                {isSaving ? "Saving..." : "Save changes"}
              </button>
              <button
                onClick={handleLeaveWithoutSaving}
                disabled={isSaving}
                className="flex-1 px-4 py-2.5 border-2 border-brand-red text-brand-red rounded-lg hover:bg-brand-red/5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-light"
              >
                Leave without saving
              </button>
            </div>
          </div>
        </div>
      )}
    </BackdashPageContainer>
  );
}

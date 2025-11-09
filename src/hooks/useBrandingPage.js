import { useState, useEffect } from "react";
import { useBusinessData } from "./useBusinessData";
import { useBranding } from "./useBranding";

/**
 * Custom hook to manage all branding page logic
 * Consolidates state management, save logic, and navigation warnings
 */
export function useBrandingPage() {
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
  const {
    isModalOpen,
    editingColor,
    handleAddColor,
    handleEditColor,
    handleSaveColor,
    handleDeleteColor,
    handleCloseModal,
  } = useBranding(brandingData.colors, updateBrandingInfo);

  // Page-level state
  const [saveMessage, setSaveMessage] = useState("");
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [showLeaveWarning, setShowLeaveWarning] = useState(false);

  // Track unsaved changes
  const markAsUnsaved = () => setHasUnsavedChanges(true);

  // Save handler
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

  // Modal handlers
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

  const handleCancelLeave = () => {
    setShowLeaveWarning(false);
    window.pendingNavigation = null;
  };

  // Wrapped handlers that mark changes as unsaved
  const handleBusinessInfoChange = (field, value) => {
    updateBusinessInfo(field, value);
    markAsUnsaved();
  };

  const handleBrandingInfoChange = (field, value) => {
    updateBrandingInfo(field, value);
    markAsUnsaved();
  };

  const handleColorSave = (colorData) => {
    handleSaveColor(colorData);
    markAsUnsaved();
  };

  const handleColorDelete = (color) => {
    handleDeleteColor(color);
    markAsUnsaved();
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
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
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

    return () => window.removeEventListener("popstate", handlePopState);
  }, [hasUnsavedChanges]);

  // Intercept navigation link clicks
  useEffect(() => {
    const handleLinkClick = (e) => {
      if (!hasUnsavedChanges) return;

      const target = e.target.closest("a");
      if (!target) return;

      const href = target.getAttribute("href");
      if (!href || href.startsWith("#")) return;

      e.preventDefault();
      e.stopPropagation();

      window.pendingNavigation = href;
      setShowLeaveWarning(true);
    };

    document.addEventListener("click", handleLinkClick, true);
    return () => document.removeEventListener("click", handleLinkClick, true);
  }, [hasUnsavedChanges]);

  return {
    // Data
    businessData,
    brandingData,
    isLoading,
    isSaving,
    saveMessage,
    hasUnsavedChanges,
    showLeaveWarning,

    // Color modal
    isModalOpen,
    editingColor,

    // Handlers
    handleBusinessInfoChange,
    handleBrandingInfoChange,
    handleSave,
    handleAddColor,
    handleEditColor,
    handleColorSave,
    handleColorDelete,
    handleCloseModal,

    // Modal handlers
    handleSaveAndLeaveToUrl,
    handleLeaveWithoutSaving,
    handleCancelLeave,
  };
}

import { useState } from "react";

/**
 * Styling-focused hook for brand colors
 * Only handles modal state and UI interactions
 * Receives data and update function from parent to avoid duplicate state
 */
export function useBranding(brandColors, updateBrandingInfo) {
  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingColor, setEditingColor] = useState(null);

  // Open modal for adding new color
  const handleAddColor = () => {
    setEditingColor(null);
    setIsModalOpen(true);
  };

  // Open modal for editing existing color
  const handleEditColor = (color) => {
    setEditingColor(color);
    setIsModalOpen(true);
  };

  // Save color (add or update)
  const handleSaveColor = (colorData) => {
    console.log("🎨 handleSaveColor called with:", colorData);
    const currentColors = brandColors || [];
    console.log("📋 Current colors:", currentColors);

    if (editingColor) {
      // Update existing color
      console.log("✏️ Editing existing color:", editingColor);
      const updatedColors = currentColors.map((c) =>
        c.id === editingColor.id ? colorData : c
      );
      console.log("🔄 Updated colors array:", updatedColors);
      updateBrandingInfo("colors", updatedColors);
    } else {
      // Add new color
      console.log("➕ Adding new color");
      const newColors = [...currentColors, colorData];
      console.log("🔄 New colors array:", newColors);
      updateBrandingInfo("colors", newColors);
    }

    // Close modal after saving
    setIsModalOpen(false);
    setEditingColor(null);
  };

  // Delete color
  const handleDeleteColor = (color) => {
    const updatedColors = brandColors.filter((c) => c.id !== color.id);
    updateBrandingInfo("colors", updatedColors);
  };

  // Close modal
  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingColor(null);
  };

  return {
    isModalOpen,
    editingColor,
    handleAddColor,
    handleEditColor,
    handleSaveColor,
    handleDeleteColor,
    handleCloseModal,
  };
}

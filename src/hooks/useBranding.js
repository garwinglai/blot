import { useBusinessData } from "./useBusinessData";

/**
 * Styling-focused hook for brand colors
 * Only handles visual/styling aspects (colors, design elements)
 * All business logic is handled by useBusinessData
 */
export function useBranding() {
  const {
    brandingData,
    isLoading,
    updateBrandingInfo,
  } = useBusinessData();

  // UI handlers for brand colors
  const handleAddColor = () => {
    // TODO: Implement add color modal
    console.log("Add color clicked");
  };

  const handleEditColor = (color) => {
    // TODO: Implement edit color modal
    console.log("Edit color:", color);
  };

  const handleDeleteColor = (color) => {
    const updatedColors = brandingData.colors.filter((c) => c.id !== color.id);
    updateBrandingInfo("colors", updatedColors);
  };

  return {
    brandColors: brandingData.colors,
    isLoading,
    handleAddColor,
    handleEditColor,
    handleDeleteColor,
  };
}

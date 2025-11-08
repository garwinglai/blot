import { useState } from "react";

// Mock brand data - will be replaced with real data from database
const MOCK_BRAND_COLORS = [
  { id: 1, name: "Primary Blue", hex: "#3B82F6", rgb: "59, 130, 246", usage: "Buttons, Links" },
  { id: 2, name: "Dark Blue", hex: "#1E40AF", rgb: "30, 64, 175", usage: "Headers" },
  { id: 3, name: "Light Gray", hex: "#F3F4F6", rgb: "243, 244, 246", usage: "Backgrounds" },
  { id: 4, name: "Success Green", hex: "#10B981", rgb: "16, 185, 129", usage: "Success states" },
];

export function useBranding() {
  const [brandColors, setBrandColors] = useState(MOCK_BRAND_COLORS);
  const [guidelines, setGuidelines] = useState({
    brandVoice: "",
    targetAudience: "",
    keyMessaging: "",
  });

  const handleAddColor = () => {
    // TODO: Implement add color functionality (open modal)
    console.log("Add color clicked");
  };

  const handleEditColor = (color) => {
    // TODO: Implement edit color functionality (open modal)
    console.log("Edit color:", color);
  };

  const handleDeleteColor = (color) => {
    // TODO: Implement delete color functionality (confirm + delete)
    console.log("Delete color:", color);
    setBrandColors(brandColors.filter((c) => c.id !== color.id));
  };

  const handleGuidelineChange = (field, value) => {
    setGuidelines((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  return {
    brandColors,
    guidelines,
    handleAddColor,
    handleEditColor,
    handleDeleteColor,
    handleGuidelineChange,
  };
}

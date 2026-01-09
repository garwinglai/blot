"use client";

import { useEffect } from "react";
import { Divider } from "@/components/ui";
import TypographyStylesGrid from "./TypographyStylesGrid";
import TypographyFontsGrid from "./TypographyFontsGrid";

// Google Fonts URL for typography style chip previews
const TYPOGRAPHY_PREVIEW_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Playfair+Display&family=Inter&family=Montserrat&family=Oswald&family=Quicksand&family=Fredoka&family=JetBrains+Mono&family=Caveat&display=swap";

// Helper to migrate old array format to new object format
function migrateTypography(data) {
  if (!data) return { mode: "styles", values: [] };
  if (data.mode && Array.isArray(data.values)) return data;
  if (Array.isArray(data)) return { mode: "styles", values: data };
  return { mode: "styles", values: [] };
}

export default function TypographySection({ selected, onUpdate }) {
  // Load Google Fonts for typography preview
  useEffect(() => {
    const link = document.createElement("link");
    link.href = TYPOGRAPHY_PREVIEW_FONTS_URL;
    link.rel = "stylesheet";
    document.head.appendChild(link);
    return () => document.head.removeChild(link);
  }, []);

  const typography = migrateTypography(selected);
  const { mode, values } = typography;

  const stylesSet = new Set(mode === "styles" ? values : []);
  const selectedFonts = mode === "fonts" ? values : [];

  const handleStyleToggle = (styleLabel) => {
    if (mode === "fonts") {
      onUpdate({ mode: "styles", values: [styleLabel] });
      return;
    }
    const isSelected = stylesSet.has(styleLabel);
    if (isSelected) {
      onUpdate({ mode: "styles", values: values.filter((s) => s !== styleLabel) });
    } else if (values.length < 3) {
      onUpdate({ mode: "styles", values: [...values, styleLabel] });
    }
  };

  const handleAddFont = (fontName) => {
    if (mode === "styles") {
      onUpdate({ mode: "fonts", values: [fontName] });
    } else if (selectedFonts.length < 2 && !selectedFonts.includes(fontName)) {
      onUpdate({ mode: "fonts", values: [...selectedFonts, fontName] });
    }
  };

  const handleRemoveFont = (fontName) => {
    onUpdate({ mode: "fonts", values: selectedFonts.filter((f) => f !== fontName) });
  };

  return (
    <div className="space-y-4">
      <TypographyStylesGrid
        selectedStyles={stylesSet}
        onToggle={handleStyleToggle}
        disabled={mode === "fonts" && selectedFonts.length > 0}
        atMax={mode === "styles" && values.length >= 3}
      />
      <Divider label="or choose specific font(s)" className="my-0" />
      <TypographyFontsGrid
        selectedFonts={selectedFonts}
        onAddFont={handleAddFont}
        onRemoveFont={handleRemoveFont}
        hasStyleSelections={mode === "styles" && values.length > 0}
      />
    </div>
  );
}

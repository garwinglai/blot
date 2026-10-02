"use client";

import TypographyFontsGrid from "./TypographyFontsGrid";

// Helper to migrate old array format to new object format
function migrateTypography(data) {
  if (!data) return { mode: "styles", values: [] };
  if (data.mode && Array.isArray(data.values)) return data;
  if (Array.isArray(data)) return { mode: "styles", values: data };
  return { mode: "styles", values: [] };
}

/**
 * The brand's typeface: one or two real fonts, which the ad layout sets its type in.
 *
 * ⚠️ NO STYLE LABELS ANY MORE (owner call 2026-10-01). "Sans-Serif", "Modern" and the rest named
 * no font, so nothing could set type in them and no ad ever read them. A kit still holding labels
 * shows none selected here until a font is chosen.
 */
export default function TypographySection({ selected, onUpdate }) {
  const { mode, values } = migrateTypography(selected);
  const selectedFonts = mode === "fonts" ? values : [];

  const handleAddFont = (fontName) => {
    if (selectedFonts.length < 2 && !selectedFonts.includes(fontName)) {
      onUpdate({ mode: "fonts", values: [...selectedFonts, fontName] });
    }
  };

  const handleRemoveFont = (fontName) => {
    onUpdate({ mode: "fonts", values: selectedFonts.filter((f) => f !== fontName) });
  };

  return (
    <TypographyFontsGrid
      selectedFonts={selectedFonts}
      onAddFont={handleAddFont}
      onRemoveFont={handleRemoveFont}
      hasStyleSelections={false}
    />
  );
}

"use client";

import { useState, useEffect } from "react";
import { SelectableChip } from "@/components/ui";
import FontPickerModal from "./FontPickerModal";

// Google Fonts URL for typography style chip previews (12 fonts for 4x3 grid)
const TYPOGRAPHY_PREVIEW_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Playfair+Display&family=Inter&family=Montserrat&family=Cormorant+Garamond&family=Oswald&family=Quicksand&family=Fredoka&family=Cormorant&family=JetBrains+Mono&family=Caveat&family=Bebas+Neue&family=Nunito&display=swap";

// Typography styles with their representative fonts (12 options for 4x3 grid)
const TYPOGRAPHY_STYLES = [
  { label: "Serif", font: "Playfair Display" },
  { label: "Sans-Serif", font: "Inter" },
  { label: "Modern", font: "Montserrat" },
  { label: "Classic", font: "Cormorant Garamond" },
  { label: "Bold", font: "Oswald" },
  { label: "Minimal", font: "Quicksand" },
  { label: "Playful", font: "Fredoka" },
  { label: "Elegant", font: "Cormorant" },
  { label: "Technical", font: "JetBrains Mono" },
  { label: "Hand-drawn", font: "Caveat" },
  { label: "Retro", font: "Bebas Neue" },
  { label: "Friendly", font: "Nunito" },
];

// Helper to migrate old array format to new object format
function migrateTypography(data) {
  if (!data) {
    return { mode: "styles", values: [] };
  }
  // Already new format
  if (data.mode && Array.isArray(data.values)) {
    return data;
  }
  // Old format: plain array of strings
  if (Array.isArray(data)) {
    return { mode: "styles", values: data };
  }
  return { mode: "styles", values: [] };
}

export default function TypographySection({ selected, onUpdate }) {
  const [showFontPicker, setShowFontPicker] = useState(false);
  const [showSwitchConfirm, setShowSwitchConfirm] = useState(false);

  // Load Google Fonts for typography preview chips
  useEffect(() => {
    const link = document.createElement("link");
    link.href = TYPOGRAPHY_PREVIEW_FONTS_URL;
    link.rel = "stylesheet";
    document.head.appendChild(link);
    return () => {
      document.head.removeChild(link);
    };
  }, []);

  // Migrate data to new format
  const typography = migrateTypography(selected);
  const { mode, values } = typography;

  const stylesSet = new Set(mode === "styles" ? values : []);
  const selectedFonts = mode === "fonts" ? values : [];

  const handleStyleToggle = (styleLabel) => {
    // If currently in fonts mode, switch to styles mode
    if (mode === "fonts") {
      onUpdate({ mode: "styles", values: [styleLabel] });
      return;
    }

    // Toggle style in styles mode
    const isSelected = stylesSet.has(styleLabel);

    // If already selected, allow deselection
    if (isSelected) {
      onUpdate({ mode: "styles", values: values.filter((s) => s !== styleLabel) });
      return;
    }

    // If not selected and already at max, don't allow more
    if (values.length >= 5) return;

    onUpdate({ mode: "styles", values: [...values, styleLabel] });
  };

  const handleAddFont = (fontName) => {
    // If currently in styles mode, switch to fonts mode
    if (mode === "styles") {
      onUpdate({ mode: "fonts", values: [fontName] });
      return;
    }

    // Add font (max 2)
    if (selectedFonts.length < 2 && !selectedFonts.includes(fontName)) {
      onUpdate({ mode: "fonts", values: [...selectedFonts, fontName] });
    }
  };

  const handleRemoveFont = (fontName) => {
    const newFonts = selectedFonts.filter((f) => f !== fontName);
    // If no fonts left, stay in fonts mode with empty array
    onUpdate({ mode: "fonts", values: newFonts });
  };

  return (
    <div className="space-y-6">
      {/* Style Descriptors Section */}
      <div>
        <h4 className="text-xs uppercase tracking-wider text-slate/60 mb-3">
          Describe your style (pick up to 5)
        </h4>
        <div className="grid grid-cols-4 gap-2">
          {TYPOGRAPHY_STYLES.map((style) => {
            const isSelected = stylesSet.has(style.label);
            const atMax = mode === "styles" && values.length >= 5;
            const disabledByFonts = mode === "fonts" && selectedFonts.length > 0;
            return (
              <SelectableChip
                key={style.label}
                label={style.label}
                fontFamily={style.font}
                selected={isSelected}
                disabled={disabledByFonts || (atMax && !isSelected)}
                onClick={() => handleStyleToggle(style.label)}
                fullWidth
              />
            );
          })}
        </div>
      </div>

      {/* Divider */}
      <div className="flex items-center gap-3">
        <div className="flex-1 border-t border-silver/30" />
        <span className="text-xs text-slate/60 uppercase tracking-wider">or choose specific font(s)</span>
        <div className="flex-1 border-t border-silver/30" />
      </div>

      {/* Font Selection Section */}
      <div>
        <h4 className="text-xs uppercase tracking-wider text-slate/60 mb-3">
          Selected ({selectedFonts.length}/2)
        </h4>
        <div className="flex flex-wrap gap-2">
          {/* Selected fonts */}
          {selectedFonts.map((fontName) => (
            <div
              key={fontName}
              className="flex items-center gap-2 px-4 py-2 bg-plum text-paper rounded-md text-sm"
              style={{ fontFamily: `"${fontName}", sans-serif` }}
            >
              <span>{fontName}</span>
              <button
                onClick={() => handleRemoveFont(fontName)}
                className="text-paper/70 hover:text-paper transition-colors"
              >
                ×
              </button>
            </div>
          ))}

          {/* Add font button */}
          {selectedFonts.length < 2 && !showSwitchConfirm && (
            <button
              onClick={() => {
                if (mode === "styles" && values.length > 0) {
                  setShowSwitchConfirm(true);
                } else {
                  setShowFontPicker(true);
                }
              }}
              className="px-4 py-2 rounded-md text-sm font-medium transition-all duration-200 border-2 border-dashed border-silver/50 text-slate hover:border-slate/50 hover:text-ink"
            >
              + Add font
            </button>
          )}
        </div>

        {/* Switch confirmation */}
        {showSwitchConfirm && (
          <div className="flex items-center gap-3 mt-3 p-3 bg-silver/20 rounded-md">
            <p className="text-sm text-slate flex-1">
              This will clear your style selections. Continue?
            </p>
            <button
              onClick={() => setShowSwitchConfirm(false)}
              className="px-3 py-1.5 text-sm text-slate hover:text-ink transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                setShowSwitchConfirm(false);
                setShowFontPicker(true);
              }}
              className="px-3 py-1.5 text-sm bg-plum text-paper rounded-md hover:bg-plum/90 transition-colors"
            >
              Continue
            </button>
          </div>
        )}

        {mode === "fonts" && selectedFonts.length > 0 && (
          <p className="text-xs text-slate/60 mt-2">
            Using specific fonts
          </p>
        )}
      </div>

      {/* Font Picker Modal */}
      <FontPickerModal
        isOpen={showFontPicker}
        onClose={() => setShowFontPicker(false)}
        onSelect={(fontName) => {
          handleAddFont(fontName);
          setShowFontPicker(false);
        }}
        selectedFonts={selectedFonts}
      />
    </div>
  );
}

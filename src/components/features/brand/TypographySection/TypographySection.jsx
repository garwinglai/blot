"use client";

import { useState, useEffect } from "react";
import { Divider, AddButton } from "@/components/ui";
import FontPickerModal from "./FontPickerModal";

// Google Fonts URL for typography style chip previews
const TYPOGRAPHY_PREVIEW_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Playfair+Display&family=Inter&family=Montserrat&family=Cormorant+Garamond&family=Oswald&family=Quicksand&family=Fredoka&family=Cormorant&family=JetBrains+Mono&family=Caveat&family=Bebas+Neue&family=Nunito&display=swap";

// Typography styles with their representative fonts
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
  if (!data) return { mode: "styles", values: [] };
  if (data.mode && Array.isArray(data.values)) return data;
  if (Array.isArray(data)) return { mode: "styles", values: data };
  return { mode: "styles", values: [] };
}

export default function TypographySection({ selected, onUpdate }) {
  const [showFontPicker, setShowFontPicker] = useState(false);
  const [showSwitchConfirm, setShowSwitchConfirm] = useState(false);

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
      return;
    }

    if (values.length >= 5) return;
    onUpdate({ mode: "styles", values: [...values, styleLabel] });
  };

  const handleAddFont = (fontName) => {
    if (mode === "styles") {
      onUpdate({ mode: "fonts", values: [fontName] });
      return;
    }
    if (selectedFonts.length < 2 && !selectedFonts.includes(fontName)) {
      onUpdate({ mode: "fonts", values: [...selectedFonts, fontName] });
    }
  };

  const handleRemoveFont = (fontName) => {
    const newFonts = selectedFonts.filter((f) => f !== fontName);
    onUpdate({ mode: "fonts", values: newFonts });
  };

  return (
    <div className="space-y-4">
      {/* Style Descriptors - bracket style like leads columns */}
      <div>
        <h4 className="text-xs uppercase tracking-wider text-slate/60 mb-3">
          Your fonts (pick up to 5)
        </h4>
        <div className="grid grid-cols-4 gap-x-6 gap-y-2">
          {TYPOGRAPHY_STYLES.map((style) => {
            const isSelected = stylesSet.has(style.label);
            const atMax = mode === "styles" && values.length >= 5;
            const disabledByFonts = mode === "fonts" && selectedFonts.length > 0;
            const disabled = disabledByFonts || (atMax && !isSelected);

            return (
              <button
                key={style.label}
                onClick={() => !disabled && handleStyleToggle(style.label)}
                disabled={disabled}
                className={`
                  py-1.5 text-base transition-colors text-center
                  ${disabled
                    ? "text-slate/30 cursor-not-allowed"
                    : isSelected
                      ? "bg-ink text-paper"
                      : "text-slate hover:text-ink cursor-pointer"
                  }
                `}
                style={{ fontFamily: `"${style.font}", sans-serif` }}
              >
                {style.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Divider */}
      <Divider label="or choose specific font(s)" className="my-0" />

      {/* Font Selection Section */}
      <div>
        <h4 className="text-xs uppercase tracking-wider text-slate/60 mb-3">
          Selected ({selectedFonts.length}/2)
        </h4>
        <div className="flex flex-wrap gap-2">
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

          {selectedFonts.length < 2 && !showSwitchConfirm && (
            <AddButton
              onClick={() => {
                if (mode === "styles" && values.length > 0) {
                  setShowSwitchConfirm(true);
                } else {
                  setShowFontPicker(true);
                }
              }}
            >
              + Add font
            </AddButton>
          )}
        </div>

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
      </div>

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

"use client";

import { useState } from "react";
import { AddButton } from "@/components/ui";
import FontPickerModal from "./FontPickerModal";

export default function TypographyFontsGrid({
  selectedFonts,
  onAddFont,
  onRemoveFont,
  hasStyleSelections = false,
}) {
  const [showFontPicker, setShowFontPicker] = useState(false);
  const [showSwitchConfirm, setShowSwitchConfirm] = useState(false);

  const handleAddClick = () => {
    if (hasStyleSelections) {
      setShowSwitchConfirm(true);
    } else {
      setShowFontPicker(true);
    }
  };

  return (
    <div>
      <h4 className="text-xs uppercase tracking-wider text-slate mb-3">
        Selected ({selectedFonts.length}/2)
      </h4>
      <div className="flex flex-wrap gap-2">
        {selectedFonts.map((fontName) => (
          <div
            key={fontName}
            className="flex items-center gap-2 px-4 py-2 bg-plum text-on-plum rounded-md text-sm"
            style={{ fontFamily: `"${fontName}", sans-serif` }}
          >
            <span>{fontName}</span>
            <button onClick={() => onRemoveFont(fontName)} className="text-cream/70 hover:text-cream transition-colors">
              ×
            </button>
          </div>
        ))}

        {selectedFonts.length < 2 && !showSwitchConfirm && (
          <AddButton onClick={handleAddClick}>+ Add font</AddButton>
        )}
      </div>

      {showSwitchConfirm && (
        <div className="flex items-center gap-3 mt-3 p-3 bg-silver/20 rounded-md">
          <p className="text-sm text-slate flex-1">This will clear your style selections. Continue?</p>
          <button onClick={() => setShowSwitchConfirm(false)} className="px-3 py-1.5 text-sm text-slate hover:text-ink transition-colors">
            Cancel
          </button>
          <button
            onClick={() => { setShowSwitchConfirm(false); setShowFontPicker(true); }}
            className="px-3 py-1.5 text-sm bg-plum text-on-plum rounded-md hover:bg-plum/90 transition-colors"
          >
            Continue
          </button>
        </div>
      )}

      <FontPickerModal
        isOpen={showFontPicker}
        onClose={() => setShowFontPicker(false)}
        onSelect={(fontName) => { onAddFont(fontName); setShowFontPicker(false); }}
        selectedFonts={selectedFonts}
      />
    </div>
  );
}

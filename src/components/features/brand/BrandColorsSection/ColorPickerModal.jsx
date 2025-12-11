"use client";

import { useState, useEffect } from "react";
import { HexColorPicker } from "react-colorful";

// Curated preset colors - grouped by family, fewer but better choices
const COLOR_GROUPS = [
  {
    name: "Warm",
    colors: [
      { hex: "#E53935", name: "Red" },
      { hex: "#FF7043", name: "Coral" },
      { hex: "#FFA726", name: "Orange" },
      { hex: "#FFCA28", name: "Yellow" },
    ],
  },
  {
    name: "Cool",
    colors: [
      { hex: "#42A5F5", name: "Blue" },
      { hex: "#26C6DA", name: "Cyan" },
      { hex: "#5C6BC0", name: "Indigo" },
      { hex: "#1E3A5F", name: "Navy" },
    ],
  },
  {
    name: "Nature",
    colors: [
      { hex: "#66BB6A", name: "Green" },
      { hex: "#26A69A", name: "Teal" },
      { hex: "#81C784", name: "Mint" },
      { hex: "#8D6E63", name: "Brown" },
    ],
  },
  {
    name: "Vibrant",
    colors: [
      { hex: "#EC407A", name: "Pink" },
      { hex: "#AB47BC", name: "Purple" },
      { hex: "#7E57C2", name: "Violet" },
      { hex: "#FF4081", name: "Magenta" },
    ],
  },
  {
    name: "Neutral",
    colors: [
      { hex: "#FAFAFA", name: "White" },
      { hex: "#BDBDBD", name: "Silver" },
      { hex: "#616161", name: "Gray" },
      { hex: "#212121", name: "Black" },
    ],
  },
];

export default function ColorPickerModal({ isOpen, onClose, onSelect, initialColor }) {
  const [activeTab, setActiveTab] = useState("presets"); // "presets" or "custom"
  const [selectedColor, setSelectedColor] = useState(initialColor || "#7B68EE");
  const [hexInput, setHexInput] = useState(initialColor?.replace("#", "") || "7B68EE");
  const [rgbInput, setRgbInput] = useState({ r: "123", g: "104", b: "238" });

  // Update RGB when color changes
  useEffect(() => {
    const hex = selectedColor.replace("#", "");
    if (hex.length === 6) {
      const r = parseInt(hex.substring(0, 2), 16);
      const g = parseInt(hex.substring(2, 4), 16);
      const b = parseInt(hex.substring(4, 6), 16);
      setRgbInput({ r: r.toString(), g: g.toString(), b: b.toString() });
      setHexInput(hex);
    }
  }, [selectedColor]);

  const handlePresetClick = (hex) => {
    setSelectedColor(hex);
  };

  const handleCustomColorChange = (hex) => {
    setSelectedColor(hex);
  };

  const handleHexInputChange = (value) => {
    setHexInput(value);
    if (value.length === 6 && /^[0-9A-Fa-f]{6}$/.test(value)) {
      setSelectedColor(`#${value}`);
    }
  };

  const handleRgbInputChange = (channel, value) => {
    const newRgb = { ...rgbInput, [channel]: value };
    setRgbInput(newRgb);

    const r = parseInt(newRgb.r) || 0;
    const g = parseInt(newRgb.g) || 0;
    const b = parseInt(newRgb.b) || 0;

    if (r >= 0 && r <= 255 && g >= 0 && g <= 255 && b >= 0 && b <= 255) {
      const hex = `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
      setSelectedColor(hex);
    }
  };

  const handleConfirm = () => {
    onSelect(selectedColor);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-ink/20 backdrop-blur-sm" onClick={onClose} />

      {/* Modal */}
      <div className="relative bg-paper rounded-2xl shadow-xl border border-silver/30 w-full max-w-md mx-4 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-silver/20">
          <h3 className="text-lg font-medium text-ink">Choose a Color</h3>
          <button
            onClick={onClose}
            className="text-slate hover:text-ink transition-colors"
          >
            <span className="text-xl leading-none">×</span>
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-silver/20">
          <button
            onClick={() => setActiveTab("presets")}
            className={`flex-1 py-3 text-sm font-medium transition-colors ${
              activeTab === "presets"
                ? "text-ink border-b-2 border-ink"
                : "text-slate hover:text-ink"
            }`}
          >
            Presets
          </button>
          <button
            onClick={() => setActiveTab("custom")}
            className={`flex-1 py-3 text-sm font-medium transition-colors ${
              activeTab === "custom"
                ? "text-ink border-b-2 border-ink"
                : "text-slate hover:text-ink"
            }`}
          >
            Custom
          </button>
        </div>

        {/* Content - fixed height so tabs don't change modal size */}
        <div className="p-5">
          <div className="h-[200px]">
            {activeTab === "presets" ? (
              /* Grouped Preset Colors - compact layout */
              <div className="space-y-2">
                {COLOR_GROUPS.map((group) => (
                  <div key={group.name} className="flex items-center gap-3">
                    <span className="text-[10px] uppercase tracking-wider text-slate/60 w-14 flex-shrink-0">
                      {group.name}
                    </span>
                    <div className="flex gap-2">
                      {group.colors.map((color) => (
                        <button
                          key={color.hex}
                          onClick={() => handlePresetClick(color.hex)}
                          title={color.name}
                          className={`
                            w-10 h-10 rounded-lg transition-all
                            ${selectedColor.toUpperCase() === color.hex.toUpperCase()
                              ? "ring-2 ring-ink ring-offset-2"
                              : "hover:scale-105"
                            }
                            ${color.hex === "#FAFAFA" ? "border border-silver/40" : ""}
                          `}
                          style={{ backgroundColor: color.hex }}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              /* Custom Color Picker */
              <div className="flex justify-center">
                <HexColorPicker
                  color={selectedColor}
                  onChange={handleCustomColorChange}
                  style={{ width: "100%", maxWidth: "280px", height: "200px" }}
                />
              </div>
            )}
          </div>

          {/* Color Preview & Inputs - Always visible */}
          <div className="mt-5 pt-5 border-t border-silver/20">
            <div className="flex items-center gap-4">
              {/* Preview */}
              <div
                className="w-12 h-12 rounded-xl border border-silver/30 flex-shrink-0"
                style={{ backgroundColor: selectedColor }}
              />

              {/* Compact Inputs */}
              <div className="flex items-center gap-3 flex-1">
                {/* HEX Input */}
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-slate/60 uppercase tracking-wider">#</span>
                  <input
                    type="text"
                    value={hexInput}
                    onChange={(e) => handleHexInputChange(e.target.value.toUpperCase())}
                    maxLength={6}
                    className="w-20 bg-silver/20 rounded px-2 py-1.5 text-sm text-ink uppercase focus:outline-none focus:ring-1 focus:ring-plum/50"
                  />
                </div>

                <span className="text-silver/40">|</span>

                {/* RGB Input */}
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={rgbInput.r}
                    onChange={(e) => handleRgbInputChange("r", e.target.value)}
                    maxLength={3}
                    placeholder="R"
                    className="w-10 bg-silver/20 rounded px-1.5 py-1.5 text-sm text-ink text-center focus:outline-none focus:ring-1 focus:ring-plum/50"
                  />
                  <input
                    type="text"
                    value={rgbInput.g}
                    onChange={(e) => handleRgbInputChange("g", e.target.value)}
                    maxLength={3}
                    placeholder="G"
                    className="w-10 bg-silver/20 rounded px-1.5 py-1.5 text-sm text-ink text-center focus:outline-none focus:ring-1 focus:ring-plum/50"
                  />
                  <input
                    type="text"
                    value={rgbInput.b}
                    onChange={(e) => handleRgbInputChange("b", e.target.value)}
                    maxLength={3}
                    placeholder="B"
                    className="w-10 bg-silver/20 rounded px-1.5 py-1.5 text-sm text-ink text-center focus:outline-none focus:ring-1 focus:ring-plum/50"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex gap-3 px-5 py-4 border-t border-silver/20 bg-mist/30">
          <button
            onClick={onClose}
            className="flex-1 py-2 text-sm font-medium text-slate hover:text-ink border border-silver/30 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={!selectedColor}
            className={`flex-1 py-2 text-sm font-medium rounded-lg transition-colors ${
              selectedColor
                ? "text-paper bg-ink hover:bg-ink/90"
                : "text-slate/40 cursor-not-allowed"
            }`}
          >
            Add Color
          </button>
        </div>
      </div>
    </div>
  );
}

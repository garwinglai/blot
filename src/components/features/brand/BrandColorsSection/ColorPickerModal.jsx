"use client";

import { useState } from "react";

// Simple color words - typography-first approach
const COLORS = [
  { name: "Red", hex: "#E53935" },
  { name: "Orange", hex: "#FF7043" },
  { name: "Yellow", hex: "#FFCA28" },
  { name: "Green", hex: "#66BB6A" },
  { name: "Blue", hex: "#42A5F5" },
  { name: "Purple", hex: "#7E57C2" },
  { name: "Pink", hex: "#EC407A" },
  { name: "Brown", hex: "#8D6E63" },
  { name: "Gray", hex: "#616161" },
  { name: "Black", hex: "#212121" },
  { name: "White", hex: "#FAFAFA" },
];

export default function ColorPickerModal({ isOpen, onClose, onSelect }) {
  const [hexInput, setHexInput] = useState("");

  const handleColorClick = (hex) => {
    onSelect(hex);
    onClose();
  };

  const isValidHex = /^[0-9A-Fa-f]{6}$/.test(hexInput);

  const handleHexSubmit = () => {
    if (isValidHex) {
      onSelect(`#${hexInput}`);
      onClose();
    }
  };

  const handleHexKeyDown = (e) => {
    if (e.key === "Enter") handleHexSubmit();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-ink/20 backdrop-blur-sm" onClick={onClose} />

      {/* Modal */}
      <div className="relative bg-paper rounded-2xl shadow-xl border border-silver/30 w-full max-w-sm mx-4 p-6">
        {/* Title */}
        <h3 className="text-lg font-medium text-ink text-center mb-4">Pick a color</h3>
        <div className="border-t border-silver/30 mb-5" />

        {/* Color Words - wrapped into rows */}
        <div className="flex flex-wrap justify-center gap-x-4 gap-y-3 mb-6">
          {COLORS.map((color) => (
            <button
              key={color.hex}
              onClick={() => handleColorClick(color.hex)}
              className={`
                text-sm font-medium transition-all hover:scale-105
                ${color.hex === "#FAFAFA" ? "text-slate/60" : ""}
              `}
              style={{
                color: color.hex === "#FAFAFA" ? undefined : color.hex,
                textShadow: color.hex === "#FAFAFA" ? "none" : `0 0 8px ${color.hex}40`,
              }}
            >
              {color.name}
            </button>
          ))}
        </div>

        {/* Divider with "or" */}
        <div className="flex items-center gap-3 mb-5">
          <div className="flex-1 border-t border-silver/30" />
          <span className="text-xs text-slate/60 uppercase tracking-wider">or enter a hex</span>
          <div className="flex-1 border-t border-silver/30" />
        </div>

        {/* Hex Input */}
        <div className="flex items-center gap-2">
          <span className="text-slate/60 text-sm">#</span>
          <input
            type="text"
            value={hexInput}
            onChange={(e) => setHexInput(e.target.value.toUpperCase().replace("#", ""))}
            onKeyDown={handleHexKeyDown}
            maxLength={6}
            placeholder="Enter hex"
            className="flex-1 bg-silver/20 rounded-lg px-3 py-2 text-sm text-ink uppercase placeholder:text-slate/40 focus:outline-none focus:ring-2 focus:ring-plum/50"
          />
          <button
            onClick={handleHexSubmit}
            disabled={!isValidHex}
            className={`
              p-2 rounded-lg transition-colors
              ${isValidHex ? "bg-ink text-paper hover:bg-ink/90" : "bg-silver/30 text-slate/40 cursor-not-allowed"}
            `}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}

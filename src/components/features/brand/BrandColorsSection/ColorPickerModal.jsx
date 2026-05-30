"use client";

import { useState } from "react";
import { Modal, Divider } from "@/components/ui";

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

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Pick a color" maxWidth="max-w-sm">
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
        <Divider label="or enter a hex" className="mb-5 mt-0" />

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
              ${isValidHex ? "bg-coal text-cream hover:bg-coal/90" : "bg-silver/30 text-slate/40 cursor-not-allowed"}
            `}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
            </svg>
          </button>
        </div>
    </Modal>
  );
}

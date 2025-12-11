"use client";

import { useRef, useState } from "react";
import { HexColorPicker, HexColorInput } from "react-colorful";
import { useClickOutside } from "@/hooks";

export default function ColorPickerPopover({ color, onChange, onClose }) {
  const popoverRef = useRef(null);
  const [localColor, setLocalColor] = useState(color || "#7b68ee");

  useClickOutside(popoverRef, onClose);

  const handleChange = (newColor) => {
    setLocalColor(newColor);
    onChange(newColor);
  };

  return (
    <div
      ref={popoverRef}
      className="absolute top-full left-1/2 -translate-x-1/2 mt-2 z-50 bg-paper rounded-lg shadow-lg border border-silver/30 p-3"
    >
      <HexColorPicker color={localColor} onChange={handleChange} />
      <div className="mt-3 flex items-center gap-2">
        <span className="text-xs text-slate">#</span>
        <HexColorInput
          color={localColor}
          onChange={handleChange}
          className="flex-1 px-2 py-1 text-sm text-ink bg-silver/30 rounded border-none focus:outline-none focus:ring-1 focus:ring-plum/50 uppercase"
          prefixed={false}
        />
      </div>
    </div>
  );
}

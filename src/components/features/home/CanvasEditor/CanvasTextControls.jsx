"use client";

import { useState } from "react";
import CanvasFontPicker from "./CanvasFontPicker";
import ColorPopover from "@/components/ui/ColorPopover";

const FONT_SIZES = [16, 20, 24, 32, 40, 48, 64];
const QUICK_COLORS = ["#1a1a1a", "#ffffff", "#ef4444", "#3b82f6", "#22c55e"];

export default function CanvasTextControls({ layer, onStyleChange, brandFonts, orientation = "horizontal", colorControl = "swatches" }) {
  const [showFontPicker, setShowFontPicker] = useState(false);
  const style = layer?.style || {};
  const fontLabel = (style.fontFamily || "Inter").split(",")[0].replace(/'/g, "");
  const vertical = orientation === "vertical";

  return (
    <div
      className={`flex gap-2 px-3 py-1.5 bg-paper/80 backdrop-blur-sm border border-slate/15 rounded-lg shadow-sm ${
        vertical ? "flex-col items-start" : "items-center"
      }`}
    >
      {/* Font family */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setShowFontPicker((v) => !v)}
          className="px-2 py-1 text-xs font-medium bg-slate/10 rounded hover:bg-slate/20 transition-colors max-w-[120px] truncate"
          style={{ fontFamily: style.fontFamily }}
        >
          {fontLabel}
        </button>
        {showFontPicker && (
          <CanvasFontPicker
            currentFont={fontLabel}
            brandFonts={brandFonts}
            onSelect={(font) => onStyleChange({ fontFamily: font })}
            onClose={() => setShowFontPicker(false)}
          />
        )}
      </div>

      {/* Font size */}
      <select
        value={style.fontSize || 32}
        onChange={(e) => onStyleChange({ fontSize: Number(e.target.value) })}
        className="px-1 py-1 text-xs bg-slate/10 rounded border-none outline-none hover:bg-slate/20 transition-colors"
      >
        {FONT_SIZES.map((s) => (
          <option key={s} value={s}>{s}px</option>
        ))}
      </select>

      {/* Bold + Italic — kept on one row in both orientations */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onStyleChange({ fontWeight: style.fontWeight === "700" ? "400" : "700" })}
          className={`w-7 h-7 flex items-center justify-center text-xs font-bold rounded transition-colors ${
            style.fontWeight === "700" ? "bg-coal text-cream" : "bg-slate/10 hover:bg-slate/20"
          }`}
        >
          B
        </button>
        <button
          type="button"
          onClick={() => onStyleChange({ fontStyle: style.fontStyle === "italic" ? "normal" : "italic" })}
          className={`w-7 h-7 flex items-center justify-center text-xs italic rounded transition-colors ${
            style.fontStyle === "italic" ? "bg-coal text-cream" : "bg-slate/10 hover:bg-slate/20"
          }`}
        >
          I
        </button>
      </div>

      {/* Color — a pen-color popover (current color + recents), or the classic
          swatch row for the home editor. */}
      {colorControl === "popover" ? (
        <ColorPopover value={style.fill || "#1a1a1a"} onChange={(c) => onStyleChange({ fill: c })} />
      ) : (
        <div className={`flex gap-1 ${vertical ? "flex-col items-start" : "items-center"}`}>
          {QUICK_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onStyleChange({ fill: c })}
              className={`w-5 h-5 rounded-full border transition-transform ${
                style.fill === c ? "border-plum scale-110" : "border-slate/30 hover:scale-110"
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
          <input
            type="color"
            value={style.fill || "#1a1a1a"}
            onChange={(e) => onStyleChange({ fill: e.target.value })}
            className="w-5 h-5 rounded border-none p-0 hover:ring-1 hover:ring-slate/30"
          />
        </div>
      )}
    </div>
  );
}

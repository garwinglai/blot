"use client";

import { FontField, SizeField, FormatField } from "@/components/features/canvas/textControlFields";

const QUICK_COLORS = ["#1a1a1a", "#ffffff", "#ef4444", "#3b82f6", "#22c55e"];

/**
 * Horizontal text style bar for the home canvas editor — font, size, bold/italic,
 * and a quick-swatch color row. The studio uses TextToolbar instead.
 */
export default function CanvasTextControls({ layer, onStyleChange, brandFonts }) {
  const style = layer?.style || {};
  const fieldProps = { style, onStyleChange, brandFonts };

  return (
    <div className="flex items-center gap-2 px-3 py-1.5 bg-paper/80 backdrop-blur-sm border border-slate/15 rounded-lg shadow-sm">
      <div className="w-[120px]">
        <FontField {...fieldProps} />
      </div>
      <div className="w-[72px]">
        <SizeField {...fieldProps} />
      </div>
      <div className="w-16">
        <FormatField {...fieldProps} />
      </div>

      <div className="flex items-center gap-1">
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
    </div>
  );
}

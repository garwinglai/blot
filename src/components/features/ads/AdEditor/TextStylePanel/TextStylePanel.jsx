"use client";

import { useState, useEffect } from "react";

const FONT_SIZES = [16, 20, 24, 32, 40, 48, 56, 64, 72, 96];
const FONT_WEIGHTS = [
  { label: "Light", value: "300" },
  { label: "Regular", value: "400" },
  { label: "Medium", value: "500" },
  { label: "Semibold", value: "600" },
  { label: "Bold", value: "700" },
];
const TEXT_ALIGNS = [
  { label: "Left", value: "left", icon: "←" },
  { label: "Center", value: "center", icon: "↔" },
  { label: "Right", value: "right", icon: "→" },
];

/**
 * Panel for editing text layer styles
 */
export default function TextStylePanel({ layer, onStyleChange, onContentChange }) {
  const [content, setContent] = useState(layer?.content || "");
  const style = layer?.style || {};

  // Sync content when layer changes
  useEffect(() => {
    setContent(layer?.content || "");
  }, [layer?.id, layer?.content]);

  const handleContentChange = (e) => {
    const newContent = e.target.value;
    setContent(newContent);
  };

  const handleContentBlur = () => {
    if (content !== layer?.content) {
      onContentChange?.(content);
    }
  };

  const updateStyle = (key, value) => {
    onStyleChange?.({ [key]: value });
  };

  if (!layer || layer.type !== "text") {
    return (
      <div className="p-4 text-center text-slate text-sm">
        Select a text layer to edit its style
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="text-sm font-medium text-ink">Text Style</div>

      {/* Content */}
      <div className="space-y-1">
        <label className="text-xs text-slate">Content</label>
        <textarea
          value={content}
          onChange={handleContentChange}
          onBlur={handleContentBlur}
          className="w-full px-3 py-2 text-sm rounded-lg border border-silver/30 focus:border-azure focus:ring-1 focus:ring-azure/20 resize-none"
          rows={2}
          placeholder="Enter text..."
        />
      </div>

      {/* Font Size */}
      <div className="space-y-1">
        <label className="text-xs text-slate">Font Size</label>
        <select
          value={style.fontSize || 32}
          onChange={(e) => updateStyle("fontSize", parseInt(e.target.value))}
          className="w-full px-3 py-2 text-sm rounded-lg border border-silver/30 focus:border-azure focus:ring-1 focus:ring-azure/20 bg-white"
        >
          {FONT_SIZES.map((size) => (
            <option key={size} value={size}>
              {size}px
            </option>
          ))}
        </select>
      </div>

      {/* Font Weight */}
      <div className="space-y-1">
        <label className="text-xs text-slate">Weight</label>
        <div className="flex gap-1">
          {FONT_WEIGHTS.map((weight) => (
            <button
              key={weight.value}
              onClick={() => updateStyle("fontWeight", weight.value)}
              className={`flex-1 px-2 py-1.5 text-xs rounded border transition-colors ${
                style.fontWeight === weight.value
                  ? "bg-violet/10 border-violet text-violet"
                  : "border-silver/30 text-slate hover:bg-silver/10"
              }`}
            >
              {weight.label}
            </button>
          ))}
        </div>
      </div>

      {/* Text Align */}
      <div className="space-y-1">
        <label className="text-xs text-slate">Alignment</label>
        <div className="flex gap-1">
          {TEXT_ALIGNS.map((align) => (
            <button
              key={align.value}
              onClick={() => updateStyle("align", align.value)}
              className={`flex-1 px-3 py-1.5 text-sm rounded border transition-colors ${
                style.align === align.value
                  ? "bg-violet/10 border-violet text-violet"
                  : "border-silver/30 text-slate hover:bg-silver/10"
              }`}
            >
              {align.icon}
            </button>
          ))}
        </div>
      </div>

      {/* Color */}
      <div className="space-y-1">
        <label className="text-xs text-slate">Color</label>
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={style.fill || "#1a1a1a"}
            onChange={(e) => updateStyle("fill", e.target.value)}
            className="w-10 h-10 rounded border border-silver/30 hover:ring-1 hover:ring-slate/30"
          />
          <input
            type="text"
            value={style.fill || "#1a1a1a"}
            onChange={(e) => updateStyle("fill", e.target.value)}
            className="flex-1 px-3 py-2 text-sm rounded-lg border border-silver/30 focus:border-azure focus:ring-1 focus:ring-azure/20 font-mono"
            placeholder="#ffffff"
          />
        </div>
      </div>

      {/* Quick Colors */}
      <div className="space-y-1">
        <label className="text-xs text-slate">Quick Colors</label>
        <div className="flex gap-1">
          {["#ffffff", "#1a1a1a", "#ef4444", "#f59e0b", "#22c55e", "#3b82f6", "#8b5cf6"].map(
            (color) => (
              <button
                key={color}
                onClick={() => updateStyle("fill", color)}
                className={`w-8 h-8 rounded border-2 transition-transform hover:scale-110 ${
                  style.fill === color ? "border-violet" : "border-silver/30"
                }`}
                style={{ backgroundColor: color }}
              />
            )
          )}
        </div>
      </div>
    </div>
  );
}

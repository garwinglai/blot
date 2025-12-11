"use client";

import { useState, useRef } from "react";
import { HexColorPicker, HexColorInput } from "react-colorful";
import { BLOB_SHAPES } from "./BlobShapes";
import { useClickOutside } from "@/hooks";
import {
  getColorName,
  hexToRgb,
  isLightColor,
} from "@/utils/colorName";
import ColorPickerModal from "./ColorPickerModal";

// Animated gradient border edges (grape/apricot shimmer pattern)
const TILE_BORDER_EDGES = [
  { position: "top-0 left-0 right-0 h-px", animation: "animate-faq-shimmer", delay: 0, duration: 5 },
  { position: "top-0 right-0 bottom-0 w-px", animation: "animate-faq-shimmer-vertical", delay: 1.2, duration: 6 },
  { position: "bottom-0 left-0 right-0 h-px", animation: "animate-faq-shimmer-reverse", delay: 2.4, duration: 4 },
  { position: "top-0 left-0 bottom-0 w-px", animation: "animate-faq-shimmer-vertical-reverse", delay: 3.6, duration: 5 },
];

function AnimatedTileBorder() {
  return (
    <div className="absolute inset-0 rounded-xl overflow-hidden pointer-events-none">
      <div className="absolute inset-0 border border-grape/40 rounded-xl" />
      {TILE_BORDER_EDGES.map((edge, i) => (
        <div key={i} className={`absolute ${edge.position} bg-grape/40 overflow-hidden`}>
          <div
            className={`absolute inset-0 bg-apricot ${edge.animation}`}
            style={{ animationDelay: `${edge.delay}s`, animationDuration: `${edge.duration}s` }}
          />
        </div>
      ))}
    </div>
  );
}

export default function ColorTile({
  color, // { hex } or null
  slotIndex, // 0-4
  isAddTile, // true if this is the "+" tile
  onColorChange,
  onDelete,
  onAdd,
  isDragging,
}) {
  const [showPicker, setShowPicker] = useState(false);
  const [localColor, setLocalColor] = useState(color?.hex || "#7b68ee");
  const tileRef = useRef(null);

  const isLarge = slotIndex < 2;
  const BlobShape = BLOB_SHAPES[slotIndex % BLOB_SHAPES.length];

  // Color info
  const colorName = color?.hex ? getColorName(color.hex) : null;
  const rgb = color?.hex ? hexToRgb(color.hex) : null;
  const needsOutline = isLightColor(color?.hex);


  useClickOutside(tileRef, () => {
    if (showPicker) setShowPicker(false);
  });

  const handleColorChange = (newHex) => {
    setLocalColor(newHex);
    if (!isAddTile) {
      onColorChange(slotIndex, newHex);
    }
  };

  const handleDelete = (e) => {
    e.stopPropagation();
    onDelete(slotIndex);
    setShowPicker(false);
  };

  // Size classes - wider tiles to fit color names
  const tileClasses = isLarge
    ? "w-52 h-56" // 208×224px
    : "w-44 h-48"; // 176×192px

  // Larger splat sizes - fill more of the tile space
  const blobClasses = isLarge ? "w-28 h-28" : "w-20 h-20";

  // Add tile (empty slot) - opens modal color picker
  if (isAddTile) {
    return (
      <>
        {/* Empty state tile - click to add */}
        <button
          onClick={() => setShowPicker(true)}
          className={`
            ${tileClasses}
            rounded-xl border-2 border-dashed border-silver/50
            flex flex-col items-center justify-center gap-2
            text-slate/50 hover:text-slate hover:border-slate/50
            transition-colors duration-200 hover:bg-silver/10
          `}
        >
          <span className="text-2xl">+</span>
          <span className="text-sm">Add color</span>
        </button>

        {/* Color picker modal */}
        <ColorPickerModal
          isOpen={showPicker}
          onClose={() => setShowPicker(false)}
          onSelect={(hex) => {
            onAdd(hex);
            setShowPicker(false);
          }}
        />
      </>
    );
  }

  // Filled color tile
  return (
    <div
      ref={tileRef}
      className={`
        relative
        ${isDragging ? "opacity-50" : ""}
      `}
    >
      {/* Animated gradient border */}
      <AnimatedTileBorder />

      <div
        className={`
          ${tileClasses}
          rounded-xl
          flex flex-col items-center
          pt-3 pb-3 px-3
          ${isDragging ? "shadow-lg scale-105" : ""}
          cursor-grab active:cursor-grabbing
          relative
        `}
      >
        {/* Delete button - always visible, simple X */}
        <button
          onClick={handleDelete}
          className="absolute top-1.5 right-1.5 text-slate/60 hover:text-ink transition-colors z-10 w-5 h-5 flex items-center justify-center"
        >
          <span className="text-base leading-none">×</span>
        </button>

        {/* Blob shape - clickable to edit, no hover scale */}
        <button
          onClick={() => setShowPicker(!showPicker)}
          className={`${blobClasses} flex-shrink-0`}
        >
          <BlobShape
            fill={color?.hex || "#C4C4C4"}
            stroke={needsOutline ? "#1a1a1a" : undefined}
            className="w-full h-full"
          />
        </button>

        {/* Color info - pushed to bottom, left-justified with labels */}
        <div className="mt-auto text-left w-full">
          {/* Gradient divider line - swatch feel */}
          <div className="relative h-px w-full mb-2 overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-r from-grape/60 via-apricot/60 to-grape/60" />
          </div>

          <div className="space-y-0.5">
            <div className="flex items-baseline">
              <span className="text-slate/70 uppercase tracking-wider text-[10px] w-10 flex-shrink-0">NAME</span>
              <span className="text-sm font-medium text-ink truncate">{colorName || "..."}</span>
            </div>
            <div className="flex items-baseline">
              <span className="text-slate/70 uppercase tracking-wider text-[10px] w-10 flex-shrink-0">HEX</span>
              <span className="text-sm text-ink/80 uppercase truncate">{color?.hex || "..."}</span>
            </div>
            <div className="flex items-baseline">
              <span className="text-slate/70 uppercase tracking-wider text-[10px] w-10 flex-shrink-0">RGB</span>
              <span className="text-sm text-ink/80 truncate">{rgb ? `${rgb.r}, ${rgb.g}, ${rgb.b}` : "..."}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Color picker popover for editing */}
      {showPicker && (
        <div className="absolute top-full left-1/2 -translate-x-1/2 mt-2 z-50 bg-paper rounded-lg shadow-lg border border-silver/30 p-3">
          <HexColorPicker color={color?.hex || localColor} onChange={handleColorChange} />
          <div className="mt-3 flex items-center gap-2">
            <span className="text-xs text-slate">#</span>
            <HexColorInput
              color={color?.hex || localColor}
              onChange={handleColorChange}
              className="flex-1 px-2 py-1 text-sm text-ink bg-silver/30 rounded border-none focus:outline-none focus:ring-1 focus:ring-plum/50 uppercase"
              prefixed={false}
            />
          </div>
        </div>
      )}
    </div>
  );
}

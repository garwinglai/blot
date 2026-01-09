"use client";

import { useState, useRef } from "react";
import { BLOB_SHAPES } from "./BlobShapes";
import { useClickOutside } from "@/hooks";
import {
  getColorName,
  hexToRgb,
  isLightColor,
} from "@/utils/colorName";
import ColorPickerModal from "./ColorPickerModal";

export default function ColorTile({
  color, // { hex, blobIndex, customName? } or null
  slotIndex, // 0-4 (used for blob selection fallback)
  isLarge, // true for primary (large tiles), false for accents (small tiles)
  onDelete,
  onAdd,
  onUpdateName, // callback to update custom name
}) {
  const [showPicker, setShowPicker] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const [editedName, setEditedName] = useState("");
  const tileRef = useRef(null);
  const nameInputRef = useRef(null);

  // Use color's blobIndex if available, fallback to slotIndex
  const blobIndex = color?.blobIndex ?? slotIndex;
  const BlobShape = BLOB_SHAPES[blobIndex % BLOB_SHAPES.length];

  // Color info - use custom name if set, otherwise auto-generated
  const autoColorName = color?.hex ? getColorName(color.hex) : null;
  const displayName = color?.customName || autoColorName;
  const rgb = color?.hex ? hexToRgb(color.hex) : null;
  const needsOutline = isLightColor(color?.hex);

  useClickOutside(tileRef, () => {
    if (showPicker) setShowPicker(false);
    if (isEditingName) {
      setIsEditingName(false);
    }
  });

  const handleStartEditName = () => {
    setEditedName(displayName || "");
    setIsEditingName(true);
    setTimeout(() => nameInputRef.current?.focus(), 0);
  };

  const handleSaveName = () => {
    if (onUpdateName && editedName.trim() !== autoColorName) {
      onUpdateName(editedName.trim() || null); // null to clear custom name
    }
    setIsEditingName(false);
  };

  const handleNameKeyDown = (e) => {
    if (e.key === "Enter") {
      handleSaveName();
    } else if (e.key === "Escape") {
      setIsEditingName(false);
    }
  };

  const handleDelete = (e) => {
    e.stopPropagation();
    onDelete();
    setShowPicker(false);
  };

  // Size classes - all tiles same width for consistent layout
  const tileClasses = "w-[242px] h-56"; // 242×224px - same size for all tiles

  // Blob sizes - larger for primary, smaller for accents
  const blobClasses = isLarge ? "w-28 h-28" : "w-20 h-20";

  // Empty slot - show add button
  if (!color) {
    return (
      <>
        <button
          onClick={() => setShowPicker(true)}
          className={`
            ${tileClasses}
            border border-dashed border-silver
            flex flex-col items-center justify-center gap-2
            text-slate/50 hover:text-slate hover:border-slate
            transition-colors duration-200 hover:bg-silver/10
          `}
        >
          <span className="text-2xl">+</span>
          <span className="text-sm">Add color</span>
        </button>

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
    <div ref={tileRef} className="relative">
      <div
        className={`
          ${tileClasses}
          border border-silver
          flex flex-col items-center
          pt-3 pb-3 px-3
          relative
        `}
      >
        {/* Delete button */}
        <button
          onClick={handleDelete}
          className="absolute top-1.5 right-1.5 text-slate/60 hover:text-ink transition-colors z-10 w-5 h-5 flex items-center justify-center"
        >
          <span className="text-base leading-none">×</span>
        </button>

        {/* Blob shape - centered in available space above info */}
        <div className="flex-1 flex items-center justify-center">
          <div className={blobClasses}>
            <BlobShape
              fill={color.hex}
              stroke={needsOutline ? "#1a1a1a" : undefined}
              className="w-full h-full"
            />
          </div>
        </div>

        {/* Color info - pushed to bottom, left-justified with labels */}
        <div className="mt-auto text-left w-full -mx-3 px-3">
          {/* Divider line - edge to edge */}
          <div className="h-px w-[calc(100%+1.5rem)] -ml-3 mb-2 bg-silver" />

          <div className="space-y-0.5">
            <div className="flex items-center">
              <span className="text-slate/70 uppercase tracking-wider text-[10px] w-10 flex-shrink-0">NAME</span>
              {isEditingName ? (
                <input
                  ref={nameInputRef}
                  type="text"
                  value={editedName}
                  onChange={(e) => setEditedName(e.target.value)}
                  onKeyDown={handleNameKeyDown}
                  onBlur={handleSaveName}
                  className="text-sm font-medium text-ink bg-transparent border-b border-ink outline-none flex-1 min-w-0"
                />
              ) : (
                <div className="flex items-center gap-1 flex-1 min-w-0">
                  <span className="text-sm font-medium text-ink truncate">{displayName || "..."}</span>
                  {onUpdateName && (
                    <button
                      onClick={handleStartEditName}
                      className="text-slate/50 hover:text-ink transition-colors flex-shrink-0"
                    >
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                      </svg>
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="flex items-baseline">
              <span className="text-slate/70 uppercase tracking-wider text-[10px] w-10 flex-shrink-0">HEX</span>
              <span className="text-sm text-ink/80 uppercase truncate">{color.hex}</span>
            </div>
            <div className="flex items-baseline">
              <span className="text-slate/70 uppercase tracking-wider text-[10px] w-10 flex-shrink-0">RGB</span>
              <span className="text-sm text-ink/80 truncate">{rgb ? `${rgb.r}, ${rgb.g}, ${rgb.b}` : "..."}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

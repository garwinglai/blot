"use client";

import { BLOB_SHAPES } from "./BlobShapes";
import { hexToRgb, isLightColor } from "@/utils/colorName";

/**
 * Displays color info: blob shape + name/hex/rgb values
 */
export default function ColorDisplay({
  hex,
  blobIndex = 0,
  displayName,
  isLarge = false,
  onEditName,
  isEditingName = false,
  editedName = "",
  onEditedNameChange,
  onSaveName,
  onCancelEdit,
}) {
  const BlobShape = BLOB_SHAPES[blobIndex % BLOB_SHAPES.length];
  const rgb = hex ? hexToRgb(hex) : null;
  const needsOutline = isLightColor(hex);
  const blobClasses = isLarge ? "w-28 h-28" : "w-20 h-20";

  const handleKeyDown = (e) => {
    if (e.key === "Enter") onSaveName?.();
    else if (e.key === "Escape") onCancelEdit?.();
  };

  return (
    <>
      {/* Blob shape - centered in available space */}
      <div className="flex-1 flex items-center justify-center">
        <div className={blobClasses}>
          <BlobShape
            fill={hex}
            stroke={needsOutline ? "#1a1a1a" : undefined}
            className="w-full h-full"
          />
        </div>
      </div>

      {/* Color info - pushed to bottom */}
      <div className="mt-auto text-left w-full -mx-3 px-3">
        <div className="h-px w-[calc(100%+1.5rem)] -ml-3 mb-2 bg-silver" />
        <div className="space-y-0.5">
          <div className="flex items-center">
            <span className="text-slate/70 uppercase tracking-wider text-[10px] w-10 flex-shrink-0">NAME</span>
            {isEditingName ? (
              <input
                type="text"
                value={editedName}
                onChange={(e) => onEditedNameChange?.(e.target.value)}
                onKeyDown={handleKeyDown}
                onBlur={onSaveName}
                autoFocus
                className="text-sm font-medium text-ink bg-transparent border-b border-ink outline-none flex-1 min-w-0"
              />
            ) : (
              <div className="flex items-center gap-1 flex-1 min-w-0">
                <span className="text-sm font-medium text-ink truncate">{displayName || "..."}</span>
                {onEditName && (
                  <button onClick={onEditName} className="text-slate/50 hover:text-ink transition-colors flex-shrink-0">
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
            <span className="text-sm text-ink/80 uppercase truncate">{hex}</span>
          </div>
          <div className="flex items-baseline">
            <span className="text-slate/70 uppercase tracking-wider text-[10px] w-10 flex-shrink-0">RGB</span>
            <span className="text-sm text-ink/80 truncate">{rgb ? `${rgb.r}, ${rgb.g}, ${rgb.b}` : "..."}</span>
          </div>
        </div>
      </div>
    </>
  );
}

"use client";

import { useState, useRef } from "react";
import { useClickOutside } from "@/hooks";
import { useColorName } from "@/utils/colorName";
import ColorPickerModal from "./ColorPickerModal";
import ColorDisplay from "./ColorDisplay";

const TILE_CLASSES = "w-full h-56";

export default function ColorTile({ color, slotIndex, isLarge, onDelete, onAdd, onUpdateName }) {
  const [showPicker, setShowPicker] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const [editedName, setEditedName] = useState("");
  const tileRef = useRef(null);

  const blobIndex = color?.blobIndex ?? slotIndex;
  // ⚠️ null ON THE FIRST FRAME, AND THAT IS THE POINT. The 30k-colour dictionary
  // loads on demand now (see useColorName), so the swatch paints immediately and
  // the name fills in. A custom name never waits for it. Falling back to the hex
  // keeps the line occupied either way, so nothing shifts when the name lands.
  const autoColorName = useColorName(color?.hex);
  const displayName = color?.customName || autoColorName || color?.hex || null;

  useClickOutside(tileRef, () => {
    if (showPicker) setShowPicker(false);
    if (isEditingName) setIsEditingName(false);
  });

  const handleStartEditName = () => {
    setEditedName(displayName || "");
    setIsEditingName(true);
  };

  const handleSaveName = () => {
    if (onUpdateName && editedName.trim() !== autoColorName) {
      onUpdateName(editedName.trim() || null);
    }
    setIsEditingName(false);
  };

  // Empty slot - show add button
  if (!color) {
    return (
      <>
        <button
          onClick={() => setShowPicker(true)}
          className={`${TILE_CLASSES} border border-dashed border-silver flex flex-col items-center justify-center gap-2 text-slate hover:text-slate hover:border-slate transition-colors duration-200 hover:bg-silver/10`}
        >
          <span className="text-2xl">+</span>
          <span className="text-sm">Add color</span>
        </button>
        <ColorPickerModal isOpen={showPicker} onClose={() => setShowPicker(false)} onSelect={(hex) => { onAdd(hex); setShowPicker(false); }} />
      </>
    );
  }

  // Filled color tile
  return (
    <div ref={tileRef} className="relative">
      <div className={`${TILE_CLASSES} border border-silver flex flex-col items-center pt-3 pb-3 px-3 relative`}>
        <button
          onClick={(e) => { e.stopPropagation(); onDelete(); setShowPicker(false); }}
          className="absolute top-1.5 right-1.5 text-slate hover:text-ink transition-colors z-10 w-5 h-5 flex items-center justify-center"
        >
          <span className="text-base leading-none">×</span>
        </button>
        <ColorDisplay
          hex={color.hex}
          blobIndex={blobIndex}
          displayName={displayName}
          isLarge={isLarge}
          onEditName={onUpdateName ? handleStartEditName : undefined}
          isEditingName={isEditingName}
          editedName={editedName}
          onEditedNameChange={setEditedName}
          onSaveName={handleSaveName}
          onCancelEdit={() => setIsEditingName(false)}
        />
      </div>
    </div>
  );
}

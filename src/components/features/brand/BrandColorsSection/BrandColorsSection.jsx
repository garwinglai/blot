"use client";

import { useMemo } from "react";
import ColorTile from "./ColorTile";
import { migrateColors } from "@/utils/colorName";

export default function BrandColorsSection({ colors: rawColors, onUpdate }) {
  // Migrate to new primary/accents structure
  const colors = useMemo(() => migrateColors(rawColors), [rawColors]);

  const handleAdd = (section, slotIndex, hex) => {
    const newColors = {
      primary: [...colors.primary],
      accents: [...colors.accents],
    };
    // blobIndex: 0-1 for primary, 2-4 for accents
    const blobIndex = section === "primary" ? slotIndex : slotIndex + 2;
    newColors[section][slotIndex] = { hex, blobIndex };
    onUpdate(newColors);
  };

  const handleDelete = (section, slotIndex) => {
    const newColors = {
      primary: [...colors.primary],
      accents: [...colors.accents],
    };
    newColors[section][slotIndex] = null;
    onUpdate(newColors);
  };

  const handleUpdateName = (section, slotIndex, customName) => {
    const newColors = {
      primary: [...colors.primary],
      accents: [...colors.accents],
    };
    if (newColors[section][slotIndex]) {
      newColors[section][slotIndex] = {
        ...newColors[section][slotIndex],
        customName,
      };
      onUpdate(newColors);
    }
  };

  return (
    <div className="space-y-6">
      {/* PRIMARY Section */}
      <div>
        <h4 className="text-xs uppercase tracking-wider text-slate/60 mb-3">Primary</h4>
        <div className="flex gap-4">
          {[0, 1].map((i) => (
            <ColorTile
              key={`primary-${i}`}
              color={colors.primary[i]}
              slotIndex={i}
              isLarge
              onAdd={(hex) => handleAdd("primary", i, hex)}
              onDelete={() => handleDelete("primary", i)}
              onUpdateName={(name) => handleUpdateName("primary", i, name)}
            />
          ))}
        </div>
      </div>

      {/* ACCENTS Section */}
      <div>
        <h4 className="text-xs uppercase tracking-wider text-slate/60 mb-3">Accents</h4>
        <div className="flex gap-4">
          {[0, 1, 2].map((i) => (
            <ColorTile
              key={`accent-${i}`}
              color={colors.accents[i]}
              slotIndex={i + 2}
              onAdd={(hex) => handleAdd("accents", i, hex)}
              onDelete={() => handleDelete("accents", i)}
              onUpdateName={(name) => handleUpdateName("accents", i, name)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

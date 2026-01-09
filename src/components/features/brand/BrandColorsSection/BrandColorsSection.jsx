"use client";

import { useMemo } from "react";
import ColorTile from "./ColorTile";
import { migrateColors } from "@/utils/colorName";

export default function BrandColorsSection({ colors: rawColors, onUpdate }) {
  // Migrate to new primary/secondary structure (2 colors only)
  const colors = useMemo(() => {
    const migrated = migrateColors(rawColors);
    // Ensure we have primary and secondary arrays
    return {
      primary: migrated.primary?.[0] ? [migrated.primary[0]] : [null],
      secondary: migrated.primary?.[1] ? [migrated.primary[1]] : (migrated.accents?.[0] ? [migrated.accents[0]] : [null]),
    };
  }, [rawColors]);

  const handleAdd = (section, hex) => {
    const newColors = {
      primary: [...colors.primary],
      secondary: [...colors.secondary],
    };
    newColors[section][0] = { hex, blobIndex: section === "primary" ? 0 : 1 };
    onUpdate(newColors);
  };

  const handleDelete = (section) => {
    const newColors = {
      primary: [...colors.primary],
      secondary: [...colors.secondary],
    };
    newColors[section][0] = null;
    onUpdate(newColors);
  };

  const handleUpdateName = (section, customName) => {
    const newColors = {
      primary: [...colors.primary],
      secondary: [...colors.secondary],
    };
    if (newColors[section][0]) {
      newColors[section][0] = {
        ...newColors[section][0],
        customName,
      };
      onUpdate(newColors);
    }
  };

  return (
    <div className="flex gap-6">
      {/* PRIMARY */}
      <div>
        <h4 className="text-xs uppercase tracking-wider text-slate/60 mb-3">Primary</h4>
        <ColorTile
          color={colors.primary[0]}
          slotIndex={0}
          isLarge
          onAdd={(hex) => handleAdd("primary", hex)}
          onDelete={() => handleDelete("primary")}
          onUpdateName={(name) => handleUpdateName("primary", name)}
        />
      </div>

      {/* SECONDARY */}
      <div>
        <h4 className="text-xs uppercase tracking-wider text-slate/60 mb-3">Secondary</h4>
        <ColorTile
          color={colors.secondary[0]}
          slotIndex={1}
          isLarge
          onAdd={(hex) => handleAdd("secondary", hex)}
          onDelete={() => handleDelete("secondary")}
          onUpdateName={(name) => handleUpdateName("secondary", name)}
        />
      </div>
    </div>
  );
}

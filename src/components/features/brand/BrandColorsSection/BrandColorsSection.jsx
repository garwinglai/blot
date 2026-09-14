"use client";

import { useMemo } from "react";
import ColorTile from "./ColorTile";
import { migrateColors } from "@/utils/colorMath";

/**
 * The three colours Blot works from, each captioned with the job it does in an ad.
 *
 * The caption names what each colour is for, not just its rank. That is what keeps
 * the background slot from being filled with a third accent.
 */
const SLOTS = [
  { key: "primary", label: "Primary", usedFor: "Headline plates, buttons and pills." },
  { key: "secondary", label: "Secondary", usedFor: "Supporting accents and highlights." },
  {
    key: "neutral",
    label: "Background",
    usedFor: "The surface ads sit on, and the words on your buttons.",
  },
];

export default function BrandColorsSection({ colors: rawColors, onUpdate }) {
  const colors = useMemo(() => migrateColors(rawColors), [rawColors]);

  // ⚠️ Spread, don't rebuild. The write replaces brand_colors wholesale, so a fresh
  // object silently deletes every other role, including the background.
  const writeSlot = (key, value) => {
    onUpdate({ ...colors, [key]: [value] });
  };

  return (
    <div className="grid [grid-template-columns:repeat(auto-fit,minmax(160px,1fr))] gap-6">
      {SLOTS.map(({ key, label, usedFor }, index) => {
        const color = colors[key]?.[0] || null;
        return (
          <div key={key}>
            <h4 className="text-xs uppercase tracking-wider text-slate mb-1">{label}</h4>
            <p className="text-xs text-slate mb-3 min-h-8">{usedFor}</p>
            <ColorTile
              color={color}
              slotIndex={index}
              isLarge
              onAdd={(hex) => writeSlot(key, { hex, blobIndex: index })}
              onDelete={() => writeSlot(key, null)}
              onUpdateName={(customName) =>
                color && writeSlot(key, { ...color, customName })
              }
            />
          </div>
        );
      })}
    </div>
  );
}

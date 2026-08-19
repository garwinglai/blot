"use client";

import { useMemo } from "react";
import ColorTile from "./ColorTile";
import { migrateColors } from "@/utils/colorName";

/**
 * The three colours Blot works from, each captioned with the job it does in an ad.
 *
 * ⚠️ THE CAPTION IS THE FEATURE. "Primary / Secondary" says which colour ranks and
 * nothing about what either is FOR, and the art director reads the kit the same way
 * a person does. Live 2026-08-19 a white site with two accent colours was recorded
 * as a brand that IS those two colours, and its ads came back painted edge to edge
 * in them. Naming the job is what keeps the background slot from being filled with
 * a third accent.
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

  // ⚠️ SPREAD, DON'T REBUILD. Every handler here used to compose a fresh
  // { primary, secondary } and hand it to a wholesale replace, so any edit silently
  // dropped every other role — including the background the brand import now writes.
  const writeSlot = (key, value) => {
    onUpdate({ ...colors, [key]: [value] });
  };

  return (
    <div className="grid [grid-template-columns:repeat(auto-fit,minmax(160px,1fr))] gap-6">
      {SLOTS.map(({ key, label, usedFor }, index) => {
        const color = colors[key]?.[0] || null;
        return (
          <div key={key}>
            <h4 className="text-xs uppercase tracking-wider text-slate/60 mb-1">{label}</h4>
            <p className="text-xs text-slate/50 mb-3 min-h-8">{usedFor}</p>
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

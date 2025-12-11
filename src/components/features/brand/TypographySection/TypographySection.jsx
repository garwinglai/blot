"use client";

import { SelectableChip } from "../SelectableChip";

const TYPOGRAPHY_STYLES = [
  "Serif",
  "Sans-Serif",
  "Modern",
  "Classic",
  "Bold",
  "Minimal",
  "Playful",
  "Elegant",
  "Technical",
  "Hand-drawn",
];

export default function TypographySection({ selected, onUpdate }) {
  const selectedSet = new Set(selected || []);

  const handleToggle = (style) => {
    const newSelected = selectedSet.has(style)
      ? (selected || []).filter((s) => s !== style)
      : [...(selected || []), style];

    onUpdate(newSelected);
  };

  return (
    <div className="flex flex-wrap gap-2">
      {TYPOGRAPHY_STYLES.map((style) => (
        <SelectableChip
          key={style}
          label={style}
          selected={selectedSet.has(style)}
          disabled={false}
          onClick={() => handleToggle(style)}
        />
      ))}
    </div>
  );
}

"use client";

import { SelectableChip } from "@/components/ui";
import { VISUAL_STYLE_TAGS } from "@/data/brandOptions";

export default function VisualStyleSection({ selected = [], onUpdate }) {
  const selectedSet = new Set(selected);

  const handleToggle = (tagId) => {
    const isSelected = selectedSet.has(tagId);

    if (isSelected) {
      onUpdate(selected.filter((id) => id !== tagId));
    } else if (selected.length < 4) {
      onUpdate([...selected, tagId]);
    }
  };

  return (
    <div className="space-y-4">
      <h4 className="text-xs uppercase tracking-wider text-slate/60 mb-3">
        Style ({selected.length}/4)
      </h4>
      <div className="grid grid-cols-5 gap-2">
        {VISUAL_STYLE_TAGS.map((tag) => {
          const isSelected = selectedSet.has(tag.id);
          const atMax = selected.length >= 4;

          return (
            <SelectableChip
              key={tag.id}
              label={tag.label}
              selected={isSelected}
              disabled={atMax && !isSelected}
              onClick={() => handleToggle(tag.id)}
              fullWidth
            />
          );
        })}
      </div>
    </div>
  );
}

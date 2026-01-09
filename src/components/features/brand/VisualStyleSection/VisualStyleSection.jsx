"use client";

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
    <div>
      <h4 className="text-xs uppercase tracking-wider text-slate/60 mb-3">
        Your vibe ({selected.length}/4)
      </h4>
      <div className="flex flex-wrap gap-x-2 gap-y-1">
        {VISUAL_STYLE_TAGS.map((tag) => {
          const isSelected = selectedSet.has(tag.id);
          const atMax = selected.length >= 4;
          const disabled = atMax && !isSelected;

          return (
            <button
              key={tag.id}
              onClick={() => !disabled && handleToggle(tag.id)}
              disabled={disabled}
              className={`
                px-2 py-1 text-sm transition-colors
                ${disabled
                  ? "text-slate/30 cursor-not-allowed"
                  : isSelected
                    ? "bg-ink text-paper"
                    : "text-slate hover:text-ink cursor-pointer"
                }
              `}
            >
              [{tag.label}]
            </button>
          );
        })}
      </div>
    </div>
  );
}

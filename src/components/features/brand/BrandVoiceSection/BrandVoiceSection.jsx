"use client";

import { SelectableChip } from "../SelectableChip";

const VOICE_DESCRIPTORS = [
  "Professional",
  "Friendly",
  "Casual",
  "Authoritative",
  "Playful",
  "Sophisticated",
  "Bold",
  "Warm",
  "Innovative",
  "Trustworthy",
  "Energetic",
  "Calm",
  "Inspiring",
  "Educational",
  "Conversational",
];

const MAX_SELECTIONS = 5;

export default function BrandVoiceSection({ selected, onUpdate }) {
  const selectedSet = new Set(selected || []);
  const isAtLimit = selectedSet.size >= MAX_SELECTIONS;

  const handleToggle = (descriptor) => {
    if (selectedSet.has(descriptor)) {
      // Always allow deselecting
      const newSelected = (selected || []).filter((s) => s !== descriptor);
      onUpdate(newSelected);
    } else if (!isAtLimit) {
      // Only allow selecting if not at limit
      const newSelected = [...(selected || []), descriptor];
      onUpdate(newSelected);
    }
  };

  return (
    <div>
      {isAtLimit && (
        <p className="text-xs text-apricot mb-4">
          You've picked 5 — remove one to add another
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {VOICE_DESCRIPTORS.map((descriptor) => {
          const isSelected = selectedSet.has(descriptor);
          const isDisabled = !isSelected && isAtLimit;

          return (
            <SelectableChip
              key={descriptor}
              label={descriptor}
              selected={isSelected}
              disabled={isDisabled}
              onClick={() => handleToggle(descriptor)}
            />
          );
        })}
      </div>
    </div>
  );
}

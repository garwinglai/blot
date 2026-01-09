"use client";

import VoiceSpectrum from "./VoiceSpectrum";

// Voice spectrums - each row is a spectrum from subtle to bold
const VOICE_SPECTRUMS = [
  { label: "Energy", options: ["Calm", "Balanced", "Energetic"] },
  { label: "Formality", options: ["Casual", "Conversational", "Professional"] },
  { label: "Personality", options: ["Warm", "Friendly", "Playful"] },
  { label: "Presence", options: ["Approachable", "Confident", "Authoritative"] },
  { label: "Expression", options: ["Minimal", "Refined", "Bold"] },
];

export default function BrandVoiceSection({ selected, onUpdate }) {
  const selectedSet = new Set(selected || []);

  const getSelectedForCategory = (category) => {
    return category.options.find((opt) => selectedSet.has(opt)) || null;
  };

  const handleSelect = (category, descriptor) => {
    const currentSelection = getSelectedForCategory(category);

    // If clicking the already-selected option, deselect it
    if (currentSelection === descriptor) {
      onUpdate((selected || []).filter((s) => s !== descriptor));
      return;
    }

    // Replace any existing selection in this category
    const newSelected = (selected || []).filter((s) => !category.options.includes(s));
    onUpdate([...newSelected, descriptor]);
  };

  return (
    <div className="space-y-4">
      {VOICE_SPECTRUMS.map((category) => (
        <VoiceSpectrum
          key={category.label}
          label={category.label}
          options={category.options}
          selectedOption={getSelectedForCategory(category)}
          onSelect={(descriptor) => handleSelect(category, descriptor)}
        />
      ))}
    </div>
  );
}

"use client";

// Voice spectrums - each row is a spectrum from subtle to bold
// User picks ONE per row (or skips the row entirely)
const VOICE_SPECTRUMS = [
  {
    label: "Energy",
    options: ["Calm", "Balanced", "Energetic"],
  },
  {
    label: "Formality",
    options: ["Casual", "Conversational", "Professional"],
  },
  {
    label: "Personality",
    options: ["Warm", "Friendly", "Playful"],
  },
  {
    label: "Presence",
    options: ["Approachable", "Confident", "Authoritative"],
  },
  {
    label: "Expression",
    options: ["Minimal", "Refined", "Bold"],
  },
];

export default function BrandVoiceSection({ selected, onUpdate }) {
  const selectedSet = new Set(selected || []);

  // Get which option is selected for a given category
  const getSelectedForCategory = (category) => {
    return category.options.find((opt) => selectedSet.has(opt)) || null;
  };

  const handleSelect = (category, descriptor) => {
    const currentSelection = getSelectedForCategory(category);

    // If clicking the already-selected option, deselect it
    if (currentSelection === descriptor) {
      const newSelected = (selected || []).filter((s) => s !== descriptor);
      onUpdate(newSelected);
      return;
    }

    // Otherwise, replace any existing selection in this category
    let newSelected = (selected || []).filter(
      (s) => !category.options.includes(s)
    );
    newSelected = [...newSelected, descriptor];
    onUpdate(newSelected);
  };

  return (
    <div className="space-y-4">
      {VOICE_SPECTRUMS.map((category) => {
        const selectedOption = getSelectedForCategory(category);

        return (
          <div key={category.label} className="space-y-2">
            <span className="text-xs uppercase tracking-wider text-slate/60">
              {category.label}
            </span>
            <div className="relative">
              {/* Spectrum track */}
              <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-1 bg-silver/30 rounded-full" />

              {/* Options */}
              <div className="relative grid grid-cols-3 gap-2">
                {category.options.map((descriptor, index) => {
                  const isSelected = selectedOption === descriptor;
                  // Visual weight increases left to right
                  const intensity = index / (category.options.length - 1);

                  return (
                    <button
                      key={descriptor}
                      onClick={() => handleSelect(category, descriptor)}
                      className={`
                        relative px-4 py-2 rounded-md text-sm font-medium transition-all duration-200
                        ${isSelected
                          ? "bg-plum text-paper shadow-sm"
                          : "bg-paper text-ink border border-silver/40 hover:border-plum/60"
                        }
                      `}
                      style={{
                        // Subtle font weight progression
                        fontWeight: isSelected ? 500 : 400 + Math.round(intensity * 100),
                      }}
                    >
                      {descriptor}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

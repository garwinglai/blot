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
            <div className="relative flex items-center">
              {/* Spectrum line connecting the boxes - positioned to connect box centers */}
              <div className="absolute top-1/2 -translate-y-1/2 h-px bg-silver" style={{ left: "60px", width: "276px" }} />

              {/* Options - fixed width boxes, equal spacing */}
              <div className="relative grid grid-cols-3 gap-4" style={{ width: "396px" }}>
                {category.options.map((descriptor) => {
                  const isSelected = selectedOption === descriptor;

                  return (
                    <button
                      key={descriptor}
                      onClick={() => handleSelect(category, descriptor)}
                      className={`
                        relative py-1.5 text-sm border transition-colors text-center
                        ${isSelected
                          ? "bg-ink text-paper border-ink"
                          : "bg-paper text-ink border-silver hover:border-ink cursor-pointer"
                        }
                      `}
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

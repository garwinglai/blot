"use client";

// Typography styles with their representative fonts
const TYPOGRAPHY_STYLES = [
  { label: "Serif", font: "Playfair Display" },
  { label: "Sans-Serif", font: "Inter" },
  { label: "Modern", font: "Montserrat" },
  { label: "Bold", font: "Oswald" },
  { label: "Minimal", font: "Quicksand" },
  { label: "Playful", font: "Fredoka" },
  { label: "Technical", font: "JetBrains Mono" },
  { label: "Hand-drawn", font: "Caveat" },
];

export default function TypographyStylesGrid({ selectedStyles, onToggle, disabled = false, atMax = false }) {
  return (
    <div>
      <h4 className="text-xs uppercase tracking-wider text-slate/60 mb-3">
        Your fonts (pick up to 3)
      </h4>
      <div className="grid grid-cols-4 gap-x-6 gap-y-2">
        {TYPOGRAPHY_STYLES.map((style) => {
          const isSelected = selectedStyles.has(style.label);
          const isDisabled = disabled || (atMax && !isSelected);

          return (
            <button
              key={style.label}
              onClick={() => !isDisabled && onToggle(style.label)}
              disabled={isDisabled}
              className={`py-1.5 text-base transition-colors text-center ${
                isDisabled
                  ? "text-slate/30 cursor-not-allowed"
                  : isSelected
                    ? "bg-ink text-paper"
                    : "text-slate hover:text-ink cursor-pointer"
              }`}
              style={{ fontFamily: `"${style.font}", sans-serif` }}
            >
              {style.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

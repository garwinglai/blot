"use client";

export default function VoiceSpectrum({ label, options, selectedOption, onSelect }) {
  return (
    <div className="space-y-2">
      <span className="text-xs uppercase tracking-wider text-slate/60">{label}</span>
      <div className="relative flex items-center">
        {/* Spectrum line connecting the boxes */}
        <div
          className="absolute top-1/2 -translate-y-1/2 h-px bg-silver"
          style={{ left: "60px", width: "276px" }}
        />

        {/* Options - fixed width boxes, equal spacing */}
        <div className="relative grid grid-cols-3 gap-4" style={{ width: "396px" }}>
          {options.map((descriptor) => {
            const isSelected = selectedOption === descriptor;
            return (
              <button
                key={descriptor}
                onClick={() => onSelect(descriptor)}
                className={`relative py-1.5 text-sm border transition-colors text-center ${
                  isSelected
                    ? "bg-ink text-paper border-ink"
                    : "bg-paper text-ink border-silver hover:border-ink cursor-pointer"
                }`}
              >
                {descriptor}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

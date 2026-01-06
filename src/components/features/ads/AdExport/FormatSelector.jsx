"use client";

const FORMATS = [
  { value: "png", label: "PNG", description: "Best quality, larger file" },
  { value: "jpeg", label: "JPEG", description: "Smaller file, good for web" },
  { value: "webp", label: "WebP", description: "Modern format, best compression" },
];

/**
 * Format selection for export
 */
export default function FormatSelector({ value, onChange, disabled }) {
  return (
    <div className="space-y-2">
      <label className="text-sm font-medium text-ink">Format</label>
      <div className="grid grid-cols-3 gap-2">
        {FORMATS.map((format) => (
          <button
            key={format.value}
            onClick={() => onChange(format.value)}
            disabled={disabled}
            className={`p-3 rounded-lg border text-left transition-colors ${
              value === format.value
                ? "border-azure bg-azure/5"
                : "border-silver/30 hover:border-silver"
            } disabled:opacity-50`}
          >
            <div className="text-sm font-medium text-ink">{format.label}</div>
            <div className="text-xs text-slate mt-0.5">{format.description}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

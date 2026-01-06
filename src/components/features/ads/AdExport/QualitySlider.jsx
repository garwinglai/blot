"use client";

/**
 * Quality slider for JPEG/WebP export
 */
export default function QualitySlider({ value, onChange, disabled, showQuality = true }) {
  if (!showQuality) return null;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium text-ink">Quality</label>
        <span className="text-sm text-slate">{value}%</span>
      </div>
      <input
        type="range"
        min="10"
        max="100"
        step="5"
        value={value}
        onChange={(e) => onChange(parseInt(e.target.value))}
        disabled={disabled}
        className="w-full h-2 rounded-full accent-azure bg-silver/30"
      />
      <div className="flex justify-between text-xs text-slate">
        <span>Smaller file</span>
        <span>Better quality</span>
      </div>
    </div>
  );
}

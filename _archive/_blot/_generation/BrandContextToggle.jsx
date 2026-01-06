"use client";

/**
 * Toggle for including brand context in generation
 */
export default function BrandContextToggle({ checked, onChange, disabled }) {
  return (
    <label className="flex items-center gap-2 cursor-pointer select-none">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        disabled={disabled}
        className="w-4 h-4 rounded border-silver accent-plum"
      />
      <span className="text-sm text-slate">Use brand context</span>
    </label>
  );
}

"use client";

/**
 * Choose which ads this form saves to. The form attaches to the ad's creative
 * (Meta's model), so it can differ per ad — a short form on one ad, a longer one
 * on another. The ad you opened the editor from is checked by default; "All ads"
 * applies it across the campaign. Hidden when there's only one ad (nothing to pick).
 */
export default function ApplyToAdsPicker({ creatives, selected, onToggle, onSelectAll, currentAdIndex }) {
  if (!creatives || creatives.length <= 1) return null;
  const allSelected = creatives.every((c) => selected.has(c.ad_index));

  return (
    <div className="mt-5 pt-4 border-t border-silver/30">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[12px] font-medium text-ink">Apply this form to</span>
        <button
          type="button"
          onClick={() => onSelectAll(!allSelected)}
          className="text-[11px] text-plum hover:text-plum/80 transition-colors"
        >
          {allSelected ? "Only this ad" : "All ads"}
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {creatives.map((c) => {
          const checked = selected.has(c.ad_index);
          const isCurrent = c.ad_index === currentAdIndex;
          return (
            <label
              key={c.ad_index}
              className={`inline-flex items-center gap-1.5 text-[12px] px-2 py-1 rounded-md border cursor-pointer transition-colors ${
                checked ? "border-plum/40 bg-plum/[0.06] text-ink" : "border-slate/25 text-slate hover:text-ink"
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => onToggle(c.ad_index)}
                className="rounded border-slate/40 text-plum focus:ring-plum/30"
              />
              Ad {c.ad_index + 1}{isCurrent ? " (this ad)" : ""}
            </label>
          );
        })}
      </div>
    </div>
  );
}

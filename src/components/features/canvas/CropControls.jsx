"use client";

// Ad-focused aspect ratios. value = width / height; null = free (no constraint).
const RATIOS = [
  { label: "Free", value: null },
  { label: "1:1", value: 1, hint: "Square" },
  { label: "4:5", value: 4 / 5, hint: "Feed" },
  { label: "9:16", value: 9 / 16, hint: "Story / Reel" },
  { label: "16:9", value: 16 / 9, hint: "Landscape" },
  { label: "1.91:1", value: 1.91, hint: "Link" },
];

/**
 * Vertical crop bar (left-aligned, pinned beside the canvas). Picking a ratio
 * immediately reshapes the crop frame to that aspect, centered and max-fit; the
 * user can still nudge the frame and must Apply to commit.
 */
export default function CropControls({ onPick }) {
  return (
    <div className="flex flex-col gap-0.5 px-2 py-2 bg-paper/80 backdrop-blur-sm border border-slate/15 rounded-lg shadow-sm">
      <p className="text-[10px] uppercase tracking-wide text-slate/50 px-1 mb-0.5">Aspect</p>
      {RATIOS.map((r) => (
        <button
          key={r.label}
          type="button"
          onClick={() => onPick(r.value)}
          title={r.hint}
          className="flex items-center justify-between gap-3 px-2 py-1 text-[12px] text-slate hover:text-ink hover:bg-slate/10 rounded text-left transition-colors"
        >
          <span className="font-medium">{r.label}</span>
          {r.hint && <span className="text-[10px] text-slate/50">{r.hint}</span>}
        </button>
      ))}
    </div>
  );
}

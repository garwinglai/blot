"use client";

/**
 * Shared empty state for placement previews when the cohort lacks an
 * asset matching the placement's aspect ratio. Used by Feed (1:1 / 4:5),
 * Stories (9:16), and Reels (9:16).
 */
export default function PreviewEmptyState({ aspectRatio, hint }) {
  return (
    <div
      className="flex flex-col items-center justify-center bg-slate/5 border border-dashed border-slate/25 text-slate"
      style={{ aspectRatio }}
    >
      <svg className="w-8 h-8 mb-2 opacity-60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <circle cx="8.5" cy="8.5" r="1.5" />
        <path d="M21 15l-5-5L5 21" />
      </svg>
      <p className="text-xs px-3 text-center">No {aspectRatio} asset</p>
      {hint && <p className="text-[10px] text-slate/60 mt-1 px-3 text-center">{hint}</p>}
    </div>
  );
}

"use client";

/**
 * "Saved to library" badge — shown when an envelope entry has a
 * saved_to_asset_id. Three variants:
 *   - saved    (default): plain library save from the image studio
 *   - uploaded: chat upload, auto-saved on drop
 *   - used:     committed into a cohort box via "Use this creative"
 */
export default function SavedIndicator({ variant = "saved", className = "" }) {
  const isUploaded = variant === "uploaded";
  const isUsed = variant === "used";
  const label = isUploaded
    ? "Auto-saved"
    : isUsed
      ? "Added to ads"
      : "Saved to library";
  // emerald-600 (not -700) so the badge holds contrast on the dark recessed
  // footer as well as the light one — the bg tint carries it in both themes.
  const palette = isUploaded
    ? "bg-slate/10 text-slate"
    : "bg-emerald-500/15 text-emerald-600";
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full ${palette} ${className}`}>
      <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
        <path d="M5 13l4 4L19 7" />
      </svg>
      {label}
    </span>
  );
}

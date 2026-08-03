"use client";

/**
 * "Saved to library" badge — shown when an envelope entry has a
 * saved_to_asset_id. Three variants:
 *   - saved    (default): plain library save from the image studio
 *   - uploaded: chat upload, auto-saved on drop
 *   - used:     committed into a cohort box via "Use this creative"
 *
 * Pass onClick to make the badge a button — used by the library variants so the
 * user can jump straight to the asset panel and see where the image landed.
 */
export default function SavedIndicator({ variant = "saved", className = "", onClick = null }) {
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
  const base = `inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full ${palette} ${className}`;
  const check = (
    <svg className="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
      <path d="M5 13l4 4L19 7" />
    </svg>
  );
  if (!onClick) {
    return (
      <span className={base}>
        {check}
        {label}
      </span>
    );
  }
  // Clickable: the tint deepens and a chevron slides out, so the badge reads as
  // a way in rather than a static status pill.
  const hoverTint = isUploaded ? "hover:bg-slate/20" : "hover:bg-emerald-500/30";
  return (
    <button
      type="button"
      onClick={onClick}
      title="Open your library"
      className={`group ${base} ${hoverTint} cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current/40`}
    >
      {check}
      {label}
      <svg
        className="w-0 h-3 shrink-0 opacity-0 -ml-1 transition-all duration-150 group-hover:w-3 group-hover:opacity-100 group-hover:ml-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
      >
        <path d="M9 6l6 6-6 6" />
      </svg>
    </button>
  );
}

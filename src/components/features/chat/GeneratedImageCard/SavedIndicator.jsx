"use client";

/**
 * "Saved to library" badge — shown when an envelope entry has a
 * saved_to_asset_id. Distinct visual from the "Auto-saved" tag used on
 * chat uploads (passed via `variant="uploaded"`).
 */
export default function SavedIndicator({ variant = "saved", className = "" }) {
  const isUploaded = variant === "uploaded";
  const label = isUploaded ? "Auto-saved" : "Saved to library";
  const palette = isUploaded
    ? "bg-slate/10 text-slate"
    : "bg-emerald-500/15 text-emerald-700";
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full ${palette} ${className}`}>
      <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
        <path d="M5 13l4 4L19 7" />
      </svg>
      {label}
    </span>
  );
}

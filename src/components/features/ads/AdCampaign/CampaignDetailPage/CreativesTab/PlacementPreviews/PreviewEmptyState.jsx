"use client";

/**
 * Shared empty state for placement previews when the cohort lacks an
 * asset matching the placement's aspect ratio. Used by Feed (1:1 / 4:5),
 * Stories (9:16), and Reels (9:16).
 *
 * ⚠️ TWO DIFFERENT NOTHINGS, AND TELLING THEM APART IS THE POINT. "This ad has no
 * image yet" is an invitation and the fix is to drop one in. "This ad points at an
 * image that is no longer in your library" is a fault, and inviting a drop hides it —
 * the owner re-uploads, the stale asset_id stays bound, and the ad still cannot
 * render. `DELETE /api/assets` removes the row without unbinding the id from
 * creative_cohort_drafts, so the second case is reachable and has to read differently.
 */
export default function PreviewEmptyState({ aspectRatio, hint, missing = false }) {
  return (
    <div
      className={`flex flex-col items-center justify-center border border-dashed ${
        missing ? "bg-apricot/5 border-apricot-deep/30 text-apricot-deep" : "bg-slate/5 border-slate/25 text-slate"
      }`}
      style={{ aspectRatio }}
    >
      <svg className="w-8 h-8 mb-2 opacity-60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <circle cx="8.5" cy="8.5" r="1.5" />
        <path d="M21 15l-5-5L5 21" />
      </svg>
      <p className="text-xs px-3 text-center">
        {missing ? "This ad's image is missing" : `No ${aspectRatio} asset`}
      </p>
      <p className={`text-[10px] mt-1 px-3 text-center ${missing ? "text-apricot-deep/80" : "text-slate"}`}>
        {missing ? "It was removed from your library. Pick a new one." : hint}
      </p>
    </div>
  );
}

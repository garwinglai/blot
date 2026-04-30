"use client";

/**
 * The single editorial headline at the top of the Overview.
 * Hero-level typography — this is the eye-anchor of the entire surface.
 *
 * Loading state shows a skeleton. Empty state means no analysis exists yet
 * (Path B before first analyze) — the parent renders the CTA instead.
 */
export default function OverviewHeadline({ headline, isLoading }) {
  if (isLoading) {
    return (
      <div className="mb-10">
        <div className="h-8 w-3/4 bg-slate/8 rounded-md animate-pulse" />
        <div className="h-8 w-2/3 bg-slate/8 rounded-md animate-pulse mt-2" />
      </div>
    );
  }

  if (!headline) return null;

  return (
    <h1 className="mb-10 text-[24px] leading-tight font-semibold text-ink tracking-tight">
      {headline}
    </h1>
  );
}

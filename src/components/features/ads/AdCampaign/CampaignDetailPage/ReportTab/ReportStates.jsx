"use client";

import Image from "next/image";

// Empty state — no report has been run for this campaign yet. The Analyze
// control lives in the tab row (ReportControls); this just explains what it does.
export function ReportEmpty({ error }) {
  return (
    <div className="h-full flex flex-col items-center justify-center text-center px-6 -mt-24">
      <div className="max-w-md">
        <Image
          src="/blottie/chart.png"
          alt=""
          width={56}
          height={56}
          className="mx-auto mb-4 opacity-90"
          unoptimized
        />
        <h3 className="text-[15px] font-semibold text-ink">No report yet</h3>
        <p className="text-[13px] text-slate/65 mt-1">
          Click Analyze in the top right. Blot will pull this campaign from Meta, read the full funnel, and tell you what to do next.
        </p>
        {error && <p className="text-[12px] text-apricot mt-3">{error}</p>}
      </div>
    </div>
  );
}

export function ReportLoading() {
  return (
    <div className="max-w-md mx-auto text-center py-16" aria-busy="true">
      <div className="w-8 h-8 border-2 border-plum border-t-transparent rounded-full animate-spin mx-auto mb-4" />
      <p className="text-[13px] text-slate/65">Reading the funnel and benchmarking this campaign...</p>
    </div>
  );
}

function Bar({ className = "" }) {
  return <div className={`bg-slate/10 rounded animate-pulse ${className}`} />;
}

/**
 * Skeleton for the numbers region (KPIs + trend + conversion path + breakdown).
 * Shown while the window filter re-scopes — the verdict and findings stay put.
 */
export function NumbersSkeleton() {
  return (
    <div aria-busy="true">
      <div className="flex gap-8 mt-5">
        <Bar className="h-9 w-16" />
        <Bar className="h-9 w-16" />
        <Bar className="h-9 w-16" />
      </div>
      <Bar className="h-14 w-full mt-6 rounded-lg" />
      <div className="mt-7 space-y-2">
        <Bar className="h-4 w-28" />
        <Bar className="h-5 w-full" />
        <Bar className="h-5 w-full" />
        <Bar className="h-5 w-3/4" />
      </div>
      <div className="mt-7 space-y-2.5">
        <Bar className="h-4 w-24" />
        <Bar className="h-4 w-full" />
        <Bar className="h-4 w-full" />
      </div>
    </div>
  );
}

// Full memo skeleton — Reanalyze regenerates the read, recommendations, and
// findings. Mirrors the single-column layout: verdict, the moves, the rest.
export function AnalysisSkeleton() {
  return (
    <div aria-busy="true" className="space-y-8">
      <div>
        <Bar className="h-6 w-40" />
        <Bar className="h-4 w-full mt-3" />
        <Bar className="h-7 w-32 mt-5" />
      </div>
      <div className="space-y-3">
        <Bar className="h-4 w-28" />
        <Bar className="h-16 w-full" />
        <Bar className="h-16 w-full" />
      </div>
    </div>
  );
}

export function formatRelative(date) {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

"use client";

import { ChartBarIcon } from "@heroicons/react/24/outline";

// Empty state — no report has been run for this campaign yet.
export function ReportEmpty({ onRun, error, running }) {
  return (
    <div className="max-w-md mx-auto text-center py-16">
      <span className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-plum/10 mb-4">
        <ChartBarIcon className="w-6 h-6 text-plum" />
      </span>
      <h3 className="text-[15px] font-semibold text-ink">No report yet</h3>
      <p className="text-[13px] text-slate/65 mt-1 mb-5">
        Blot will pull this campaign from Meta, read the full funnel, and tell you what to do next.
      </p>
      <button
        type="button"
        onClick={onRun}
        disabled={running}
        className="text-[13px] font-medium text-paper bg-plum hover:bg-plum/90 transition-colors px-4 py-2 rounded-lg disabled:opacity-60"
      >
        {running ? "Analyzing..." : "Analyze this campaign"}
      </button>
      {error && <p className="text-[12px] text-apricot mt-3">{error}</p>}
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

// Full left-column skeleton — Reanalyze regenerates the verdict + findings too.
export function AnalysisSkeleton() {
  return (
    <div aria-busy="true">
      <Bar className="h-6 w-40" />
      <NumbersSkeleton />
      <div className="mt-8 space-y-3">
        <Bar className="h-4 w-32" />
        <Bar className="h-12 w-full" />
        <Bar className="h-12 w-full" />
      </div>
    </div>
  );
}

// Right-column skeleton — recommendations also regenerate on Reanalyze.
export function ActionsSkeleton() {
  return (
    <div aria-busy="true" className="space-y-3">
      <Bar className="h-4 w-28" />
      <Bar className="h-24 w-full rounded-xl" />
      <Bar className="h-24 w-full rounded-xl" />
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

"use client";

import { SparklesIcon } from "@heroicons/react/24/outline";

/**
 * Full-page empty state for Meta-imported campaigns that haven't been
 * analyzed yet. Replaces the inline EmptyRow stub from OverviewHero.
 *
 * One job: get the user to click Analyze. After that, the editorial
 * Overview pipeline takes over.
 */
export default function EmptyState({ onAnalyze, error, isAnalyzing }) {
  return (
    <div className="py-16 max-w-md mx-auto text-center">
      <h1 className="text-[20px] font-semibold text-ink mb-2">
        Let Blot read this campaign
      </h1>
      <p className="text-[14px] text-slate leading-relaxed mb-6">
        Blot will look at the data, compare it to playbooks and benchmarks,
        and tell you what's working, what to watch, and what to do next.
      </p>
      {error && <p className="text-[12px] text-apricot mb-3">{error}</p>}
      <button
        type="button"
        onClick={onAnalyze}
        disabled={isAnalyzing}
        className="inline-flex items-center gap-2 text-[14px] font-medium text-cream bg-plum hover:bg-plum/90 transition-colors px-4 py-2 rounded-md disabled:opacity-60"
      >
        <SparklesIcon className={`w-4 h-4 ${isAnalyzing ? "animate-pulse" : ""}`} />
        {isAnalyzing ? "Analyzing..." : "Analyze campaign"}
      </button>
    </div>
  );
}

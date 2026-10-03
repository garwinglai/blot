"use client";

const ALL_STEPS = [
  { key: "crawl", label: "Crawling site" },
  { key: "analysis", label: "Analyzing brand" },
  { key: "images", label: "Classifying images" },
  { key: "benchmarks", label: "Loading benchmarks" },
  { key: "saving", label: "Saving" },
];

/**
 * The import's progress on one line: the step it is on, how far through, and a way out. The
 * skeleton below already says the kit is filling in, so a five-row checklist only cost height.
 */
export default function ImportProgress({ progress = [], elapsedSeconds = 0, onCancel }) {
  const seen = new Map(progress.map((p) => [p.step, p]));
  const doneCount = ALL_STEPS.filter((s) => seen.get(s.key)?.done).length;
  const current = ALL_STEPS.find((s) => seen.has(s.key) && !seen.get(s.key).done)
    || ALL_STEPS[Math.min(doneCount, ALL_STEPS.length - 1)];

  return (
    <div role="status" className="flex items-center gap-2.5 h-8 text-[13px]">
      <span className="w-3.5 h-3.5 rounded-full border-2 border-slate/30 border-t-ink animate-spin shrink-0" />
      <span className="text-ink truncate">{current.label}</span>
      <span className="text-slate tabular-nums">{doneCount}/{ALL_STEPS.length}</span>
      <span className="ml-auto text-xs text-slate tabular-nums">{elapsedSeconds}s</span>
      {onCancel && (
        <button type="button" onClick={onCancel} className="text-xs text-slate hover:text-apricot-deep transition-colors">
          Cancel
        </button>
      )}
    </div>
  );
}

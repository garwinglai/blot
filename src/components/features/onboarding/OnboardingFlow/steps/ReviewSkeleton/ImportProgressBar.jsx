const TOTAL_STEPS = 4; // crawl → analysis → images → saving

export default function ImportProgressBar({ progress = [] }) {
  const doneCount = progress.filter((p) => p.done).length;
  const isIndeterminate = progress.length === 0;
  const percentage = isIndeterminate ? 0 : Math.round((doneCount / TOTAL_STEPS) * 100);

  // Show the most recent in-progress step, or the last completed one
  const activeStep = [...progress].reverse().find((p) => !p.done) || progress[progress.length - 1];
  const statusText = activeStep?.status || "Starting brand analysis...";

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate">{statusText}</p>
        {!isIndeterminate && (
          <span className="text-xs text-slate/60">{percentage}%</span>
        )}
      </div>
      <div className="w-full h-1 bg-silver/30 rounded-full overflow-hidden">
        {isIndeterminate ? (
          <div className="h-full w-1/4 bg-plum rounded-full animate-progress-indeterminate" />
        ) : (
          <div
            className="h-full bg-plum rounded-full transition-all duration-500 ease-out"
            style={{ width: `${Math.max(percentage, 5)}%` }}
          />
        )}
      </div>
      <p className="text-xs text-slate/40">This can take a few seconds to a few minutes depending on the size of your website.</p>
    </div>
  );
}

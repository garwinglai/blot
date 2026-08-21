"use client";

/**
 * Placeholder rows while the launch checks run.
 *
 * ⚠️ THIS REPLACED A BARE LINE OF TEXT, AND THE SHAPE IS THE POINT. The section
 * used to render "Running launch checks…" with no heading and no rows, so the
 * whole block appeared out of nothing and shoved the page down once the answer
 * arrived. The conversion-event gate reads a pixel's 28-day event history — two
 * Meta calls, several seconds — so this is now the state the owner sees most
 * often on a first load, not a flash.
 *
 * Row count matches the usual gate list, so the reserved space is close to what
 * lands and the page barely moves.
 */
export default function GateRowSkeleton({ rows = 4 }) {
  return (
    <div className="space-y-2" aria-busy="true" aria-live="polite">
      <span className="sr-only">Running launch checks</span>
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className="flex items-start gap-3 rounded-lg border border-ink/10 bg-coal/[0.02] p-3"
        >
          <div className="mt-0.5 h-5 w-5 shrink-0 animate-pulse rounded-full bg-slate/15" />
          <div className="min-w-0 flex-1 space-y-2 py-0.5">
            {/* Two bars: the gate's title, then its detail line. Widths vary per
                row so the block reads as content loading, not a progress bar. */}
            <div
              className="h-2.5 animate-pulse rounded bg-slate/15"
              style={{ width: `${38 + ((i * 13) % 22)}%` }}
            />
            <div
              className="h-2 animate-pulse rounded bg-slate/10"
              style={{ width: `${60 + ((i * 17) % 25)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

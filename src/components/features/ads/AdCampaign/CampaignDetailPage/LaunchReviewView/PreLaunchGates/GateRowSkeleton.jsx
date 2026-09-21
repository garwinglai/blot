"use client";

/**
 * Placeholder rows while the launch checks run.
 *
 * The conversion-event gate reads a pixel's 28-day event history — two Meta
 * calls, several seconds — so this is the state the owner sees on most first
 * loads, not a flash. Same card and row metrics as the real list, so the
 * reserved space is close to what lands and the page barely moves.
 */
export default function GateRowSkeleton({ rows = 6 }) {
  return (
    <div
      className="overflow-hidden rounded-lg border border-slate/15 border-l-2 border-l-plum/30 bg-paper"
      aria-busy="true"
      aria-live="polite"
    >
      <span className="sr-only">Running launch checks</span>
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className="flex items-center gap-3 border-b border-slate/10 px-4 py-3 last:border-b-0"
        >
          <div className="h-4 w-4 shrink-0 animate-pulse rounded-full bg-slate/15" />
          {/* Label column, then the fact — widths vary per row so the block
              reads as content loading, not a progress bar. */}
          <div className="h-2.5 w-28 shrink-0 animate-pulse rounded bg-slate/15" />
          <div
            className="h-2.5 animate-pulse rounded bg-slate/10"
            style={{ width: `${30 + ((i * 17) % 28)}%` }}
          />
        </div>
      ))}
    </div>
  );
}

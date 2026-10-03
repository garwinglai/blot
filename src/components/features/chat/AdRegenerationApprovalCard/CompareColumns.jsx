"use client";

/**
 * Current beside New, the shape every row of a redraft card shares, text and pictures alike.
 *
 * ⚠️ WIDTH-AWARE BY CONTAINER, NOT VIEWPORT. The chat column is resized by the owner, so a
 * screen breakpoint would keep two columns in a chat squeezed to a sliver. The row measures
 * itself: side by side from 28rem of row width, stacked below it, Current on top either way so
 * the reading order never flips.
 *
 * Current is dimmed rather than struck through. The caption already says which is which, and a
 * line through a picture is not a thing.
 */
export default function CompareColumns({ current, next, showCurrent = true }) {
  return (
    <div className="@container">
      <div className={`grid gap-3 ${showCurrent ? "@md:grid-cols-2 @md:gap-4" : ""}`}>
        {showCurrent && (
          <div className="min-w-0">
            <Caption>Current</Caption>
            <div className="opacity-55">{current}</div>
          </div>
        )}
        <div className="min-w-0">
          <Caption accent>New</Caption>
          {next}
        </div>
      </div>
    </div>
  );
}

function Caption({ children, accent = false }) {
  return (
    <p className={`mb-1.5 text-[10px] font-semibold uppercase tracking-wide ${accent ? "text-plum" : "text-slate"}`}>
      {children}
    </p>
  );
}

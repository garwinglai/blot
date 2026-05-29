"use client";

/**
 * Rendered while phase_state.status === "generating" — runBatch is writing
 * the whole cohort in a single LLM pass, then lands every ad in one write.
 *
 * There's no per-ad progress to show anymore (one call composes the entire
 * set so it can guarantee no two ads repeat a headline or hook), so this is
 * an honest indeterminate state rather than a counter that sits at 0 then
 * jumps to N. Shows the ad count so the wait has context.
 */
export default function CreativeGeneratingState({ progress }) {
  const total = progress?.total || 0;
  const headline = total > 0 ? `Writing your ${total} ${total === 1 ? "ad" : "ads"}.` : "Writing your ads.";

  return (
    <div className="h-full flex flex-col items-center justify-center px-6 py-12">
      <div className="max-w-md w-full text-center">
        <h2 className="text-[18px] font-semibold text-ink mb-2 leading-tight">
          {headline}
        </h2>
        <p className="text-[13px] text-slate/70 leading-relaxed mb-6">
          Drafting the whole set in one pass so no two ads repeat a headline or hook. This takes about a minute.
        </p>

        <div className="h-1.5 w-full rounded-full bg-slate/10 overflow-hidden">
          <div className="h-full w-1/2 rounded-full bg-plum animate-pulse" />
        </div>
      </div>
    </div>
  );
}

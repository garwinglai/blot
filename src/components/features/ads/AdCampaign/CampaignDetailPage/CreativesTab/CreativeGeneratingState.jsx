"use client";

/**
 * Rendered while phase_state.status === "generating" — runBatch is filling
 * cohort_drafts ad-by-ad and the form would otherwise show partial state.
 *
 * Replaces the prior blank `<div className="h-full" />` loader. Direct copy
 * ("Let's build your ads") not "planning angles" softness. Shows real
 * progress (X of N done, current angle) pulled from phase_state.generation
 * _progress so users see why they're waiting.
 */
export default function CreativeGeneratingState({ progress }) {
  const total = progress?.total || 0;
  const completed = Math.min(progress?.completed || 0, total);
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  const currentAngle = progress?.current_angle || null;

  return (
    <div className="h-full flex flex-col items-center justify-center px-6 py-12">
      <div className="max-w-md w-full text-center">
        <h2 className="text-[18px] font-semibold text-ink mb-2 leading-tight">
          Let&apos;s build your ads.
        </h2>
        <p className="text-[13px] text-slate/70 leading-relaxed mb-6">
          Reading your plan, voice anchors, and past learnings to draft each ad.
        </p>

        <div className="w-full">
          <div className="flex items-center justify-between text-[11px] text-slate/65 mb-1.5">
            <span>{completed} of {total} ads drafted</span>
            <span>{pct}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate/10 overflow-hidden">
            <div
              className="h-full bg-plum transition-[width] duration-500 ease-out"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {currentAngle && (
          <p className="mt-4 text-[12px] text-slate/55">
            Drafting <span className="text-ink font-medium">{currentAngle}</span>…
          </p>
        )}
      </div>
    </div>
  );
}

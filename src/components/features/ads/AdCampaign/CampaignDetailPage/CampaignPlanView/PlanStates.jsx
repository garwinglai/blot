"use client";

/**
 * ⚠️ The loading state is the page's own shape, not SkeletonRows — this page
 * has no rows to promise. Redraw it whenever the page's shape changes: today
 * that's a title, three fact rows, and the flight bar.
 */
export function PlanLoading() {
  return (
    <div className="max-w-[68ch] pt-6 space-y-8" role="status" aria-label="Loading the campaign strategy">
      <div>
        <div className="h-[22px] w-52 rounded-sm bg-silver/25" />
        <div className="mt-3 h-[13px] w-4/5 rounded-sm bg-silver/20" />
      </div>
      <div className="space-y-5">
        {[36, 28, 44].map((w, i) => (
          <div key={i} className="grid grid-cols-[10rem_1fr] gap-4">
            <div className="mt-[5px] h-[9px] w-20 rounded-sm bg-silver/25" />
            <div className="h-[13px] rounded-sm bg-silver/20" style={{ width: `${w}%` }} />
          </div>
        ))}
      </div>
      <div className="border-t border-silver/20 pt-10">
        <div className="h-[14px] w-24 rounded-sm bg-silver/25" />
        <div className="mt-6 flex gap-[3px]">
          {[21, 24, 55].map((grow, i) => (
            <span key={i} style={{ flexGrow: grow, flexBasis: 0 }} className="h-[6px] rounded-full bg-silver/30" />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Nothing to report yet. Said in the same voice as the strategy itself rather than
 * as a system message about missing data.
 */
export default function PlanEmpty() {
  return (
    <div className="max-w-[54ch] pt-6">
      <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.015em] text-ink">
        Campaign strategy
      </h1>
      <p className="mt-3 text-[15px] leading-relaxed text-ink">
        Blot has not worked out the strategy for this campaign yet.
      </p>
      <p className="mt-3 text-[13px] leading-relaxed text-slate">
        This page fills in when Blot builds the campaign. If you would rather settle the goal
        and the numbers first, ask in chat and it will start there.
      </p>
    </div>
  );
}

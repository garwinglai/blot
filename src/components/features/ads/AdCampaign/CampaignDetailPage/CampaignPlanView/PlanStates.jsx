"use client";

/**
 * ⚠️ NO PAGE PADDING AND NO OUTER MEASURE HERE. The builder's pane box owns both
 * (see DraftBuilder's paneBox) and every pane is given the same inset so clicking
 * through the tree does not move the page under the reader. These two carried
 * their own `px-8 pt-8` on top of it while the filled plan beside them carried
 * none — so the Plan step sat 32px further in on a hand-built draft, which only
 * ever shows the empty state, than on one Blot wrote. A text measure is fine;
 * a page inset is the pane's to give.
 */

/**
 * ⚠️ The loading state is the page's own shape, not SkeletonRows. Redraw it whenever
 * the page's shape changes: today that's the title and its one line, the Summary's
 * grid of cells, and the timeline bar.
 */
export function PlanLoading() {
  return (
    <div role="status" aria-label="Loading the campaign plan">
      <div className="h-[22px] w-44 rounded-sm bg-silver/25" />
      <div className="mt-3 h-[12px] w-64 rounded-sm bg-silver/20" />
      <div className="mt-8 border-t border-silver/20 pt-7">
        <div className="h-[13px] w-20 rounded-sm bg-silver/25" />
        <div className="mt-4 grid grid-cols-3 gap-y-5 @max-[560px]:grid-cols-2">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="space-y-2">
              <div className="h-[9px] w-20 rounded-sm bg-silver/20" />
              <div className="h-[13px] w-28 rounded-sm bg-silver/25" />
            </div>
          ))}
        </div>
      </div>
      <div className="mt-8 border-t border-silver/20 pt-7">
        <div className="h-[13px] w-20 rounded-sm bg-silver/25" />
        <div className="mt-6 flex gap-1.5">
          {[6, 7].map((grow, i) => (
            <span key={i} style={{ flexGrow: grow, flexBasis: 0 }} className="h-2 rounded-full bg-silver/30" />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Nothing to show yet. Says so plainly, and says what fills it. */
export default function PlanEmpty() {
  return (
    <div className="max-w-[54ch]">
      <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.015em] text-ink">
        Campaign Plan
      </h1>
      <p className="mt-3 text-[15px] leading-relaxed text-ink">
        Blot has not worked out the plan for this campaign yet.
      </p>
      <p className="mt-3 text-[13px] leading-relaxed text-slate">
        This page fills in when Blot builds the campaign. If you would rather settle the goal
        and the numbers first, ask in chat and it will start there.
      </p>
    </div>
  );
}

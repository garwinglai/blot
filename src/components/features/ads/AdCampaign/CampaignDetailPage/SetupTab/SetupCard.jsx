"use client";

/**
 * The card chrome the plan wizard uses, so Setup and the draft page read as one surface.
 * It copies PlanAdSetCard's layout, so owners recognise the values as editable.
 *
 * `[&>*]:px-4` on the row well is load-bearing: PlanContextRow and MoreOptionsSection are
 * written to be unpadded so their dividers line up edge to edge inside it.
 */
export default function SetupCard({ index, kind, title, right, children }) {
  return (
    <div className="rounded-lg border border-slate/15 border-l-2 border-l-plum/30 bg-paper overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-1">
        <div className="flex items-center gap-1.5 min-w-0 text-[13px] font-medium">
          {index != null && (
            <span className="shrink-0 text-slate/70 tabular-nums">{index}</span>
          )}
          {kind && (
            <>
              <span className="shrink-0 text-slate/70">{kind}</span>
              <span aria-hidden className="shrink-0 text-slate/30">|</span>
            </>
          )}
          <span className="min-w-0 truncate text-ink" title={title}>{title}</span>
        </div>
        {right}
      </div>
      <div className="[&>*]:px-4">{children}</div>
    </div>
  );
}

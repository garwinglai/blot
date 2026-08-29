"use client";

/**
 * The card chrome the plan wizard uses, so Setup and the draft page read as one surface.
 *
 * ⚠️ IT DELIBERATELY COPIES PlanAdSetCard RATHER THAN INVENTING A LAYOUT. The first pass at
 * this tab used a definition list of its own design, and the result looked like a report:
 * nothing about it said the values could be changed. Matching the wizard's card — the plum
 * left rule, the index badge, the [&>*]:px-4 row well feeding PlanContextRow — is what tells
 * an owner "this is the same kind of thing you edited when you built the campaign", without
 * a single word of instruction. The visual language IS the affordance.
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

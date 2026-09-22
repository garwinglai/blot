"use client";

/**
 * A titled well of PlanContextRows — the card chrome the launch review summarises in.
 *
 * ⚠️ IT LIVES IN shared/ BECAUSE THE SETUP TAB NO LONGER HAS CARDS. It was SetupTab/SetupCard
 * back when Setup rendered the live campaign as label-and-value rows in a box. Setup now
 * renders the draft's own settings sections, which have headings rather than cards, so the
 * only thing left using this is the launch review — and a component sitting in a folder that
 * stopped importing it is how the next person learns the wrong pattern.
 *
 * `[&>*]:px-4` on the row well is load-bearing: PlanContextRow and MoreOptionsSection are
 * written to be unpadded so their dividers line up edge to edge inside it.
 */
export default function SettingsCard({ index, kind, title, right, children }) {
  return (
    <div className="rounded-lg border border-slate/15 border-l-2 border-l-plum/30 bg-paper overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-1">
        <div className="flex items-center gap-1.5 min-w-0 text-[13px] font-medium">
          {index != null && (
            <span className="shrink-0 text-slate tabular-nums">{index}</span>
          )}
          {kind && (
            <>
              <span className="shrink-0 text-slate">{kind}</span>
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

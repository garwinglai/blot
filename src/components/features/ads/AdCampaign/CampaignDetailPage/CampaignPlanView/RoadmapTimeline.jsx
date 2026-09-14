"use client";

/**
 * The flight, drawn to scale.
 *
 * ⚠️ Must stay drawn to scale, not equal thirds. Read as a list the phases
 * look even; drawn to scale on a 30-day flight they are 21% / 24% / 55%, and
 * most of the money goes out after the decision to back a winner.
 *
 * ⚠️ One tone for all three segments, separated by a real gap, not a tone step
 * per segment. `ink` is light in dark mode, so a stepped-down tone like ink/25
 * goes nearly invisible there and would hide the longest (last) phase.
 *
 * Widths come from `flexGrow`, so the bar is proportional at any panel width without
 * measuring anything — the panel is drag-resizable and percentage math would need a
 * ResizeObserver to stay honest.
 */
export default function RoadmapTimeline({ phases }) {
  const spans = phases.map((p) => Math.max(1, p.to - p.from));
  const last = phases[phases.length - 1];

  return (
    <figure className="mb-8">
      {/* Phase names sit over their own segment while there is room to read them.
          Under 560px they would truncate to two words each, so the list below
          carries them instead. */}
      <div className="flex gap-[5px] @max-[560px]:hidden" aria-hidden="true">
        {phases.map((p, i) => (
          <p key={p.key} style={{ flexGrow: spans[i], flexBasis: 0 }} className="min-w-0 truncate pr-2 text-[12.5px] leading-none text-ink">
            {p.title}
          </p>
        ))}
      </div>

      <div className="mt-2.5 flex gap-[5px]">
        {phases.map((p, i) => (
          <span
            key={p.key}
            style={{ flexGrow: spans[i], flexBasis: 0 }}
            className="h-[7px] rounded-full bg-ink/70"
          />
        ))}
      </div>

      <div className="mt-2 flex gap-[5px]">
        {phases.map((p, i) => (
          <div key={p.key} style={{ flexGrow: spans[i], flexBasis: 0 }} className="flex min-w-0 justify-between">
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-slate">Day {p.from}</span>
            {i === phases.length - 1 && (
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-slate">Day {last.to}</span>
            )}
          </div>
        ))}
      </div>
    </figure>
  );
}

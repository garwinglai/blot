"use client";

/**
 * The flight, drawn to scale.
 *
 * ⚠️ IT EARNS ITS SPACE BY CARRYING A FACT THE PROSE DOES NOT. Read as a list, the
 * three phases look like equal thirds. Drawn to scale on a 30-day flight they are
 * 21% / 24% / 55% — most of the money goes out AFTER the decision to back a winner,
 * which is the single most useful thing an owner can know before approving. A
 * decorative timeline would be slop; this one changes what you understand.
 *
 * ⚠️ ONE TONE FOR ALL THREE SEGMENTS, SEPARATED BY A REAL GAP. The first pass stepped
 * the tone back across them (ink, ink/55, ink/25) to argue that certainty falls off
 * into the future. In dark mode `ink` is a light colour on a dark ground, so ink/25
 * went nearly invisible and the third phase — the longest one, the whole point of the
 * figure — disappeared. A device that only survives one theme is decoration. The gap
 * separates the phases in both.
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

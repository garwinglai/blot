import { PHASE_TONE, PhaseSwatch } from "./planTones";
import { dayPosition, edgeShift, timelineTicks } from "./timelineTicks";

/**
 * The flight, drawn to scale: what each phase is for, the bar, a pin on every
 * checkpoint day, and the day numbers under them.
 *
 * ⚠️ The bar stays to scale, not equal parts. On a 30 day flight the phases are 6, 7
 * and 16 days, and most of the money goes out after the decision to back a winner.
 * Widths come from `flexGrow`, so it holds at any panel width without measuring.
 *
 * The phase legend above is equal columns, deliberately not to scale: a 6 day phase's
 * name and sentence would be crushed into a sixth of the row.
 */
export default function RoadmapTimeline({ phases, durationDays, pinDays }) {
  const spans = phases.map((p) => Math.max(1, p.to - p.from));
  const ticks = timelineTicks(durationDays, pinDays);

  return (
    <figure className="mt-3">
      <div className={`grid gap-x-6 gap-y-3 ${phases.length > 2 ? "grid-cols-3" : "grid-cols-2"} @max-[560px]:grid-cols-1`}>
        {phases.map((p) => (
          <div key={p.key} className="min-w-0">
            <p className="flex flex-wrap items-center gap-x-2 text-[13.5px] font-semibold text-ink">
              <PhaseSwatch phase={p.key} />
              {p.title}
              <span className="text-[12.5px] font-normal tabular-nums text-slate">Days {p.from} to {p.to}</span>
            </p>
            <p className="mt-1 max-w-[46ch] text-[13px] leading-relaxed text-slate">{p.detail}</p>
          </div>
        ))}
      </div>

      <div className="relative mt-4 flex gap-1.5" aria-hidden="true">
        {phases.map((p, i) => (
          <span key={p.key} style={{ flexGrow: spans[i], flexBasis: 0 }} className={`h-2 rounded-full ${PHASE_TONE[p.key]}`} />
        ))}
        {[...new Set(pinDays)].map((day) => {
          const pct = dayPosition(day, durationDays);
          return (
            <i
              key={day}
              style={{ left: `${pct}%` }}
              className={`absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border-2 border-ink bg-paper ${edgeShift(pct)}`}
            />
          );
        })}
      </div>

      <div className="relative mt-1.5 h-4 text-[11.5px] tabular-nums text-slate" aria-hidden="true">
        {ticks.map((t, i) => (
          <span key={t.day} style={{ left: `${t.pct}%` }} className={`absolute top-0 whitespace-nowrap ${edgeShift(t.pct)}`}>
            {i === 0 ? `Day ${t.day}` : t.day}
          </span>
        ))}
      </div>
    </figure>
  );
}

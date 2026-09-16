/**
 * How the campaign is run after launch, stretch by stretch down a line: what gets checked,
 * then each thing that would make Blot act and what it does. A setup or spending problem
 * is tinted apart from a results signal, since one is something broken and the other is
 * the test answering.
 */
const TONE = {
  setup: "bg-apricot/20 text-apricot-deep",
  delivery: "bg-amber/20 text-amber-deep",
  data: "bg-sage/20 text-sage-deep",
};

export default function WatchTimeline({ stretches = [] }) {
  if (!stretches.length) return null;
  return (
    <ol className="my-3">
      {stretches.map((stretch, i) => (
        <li key={`${stretch.title}-${i}`} className="relative pb-4 pl-6 last:pb-0">
          {i < stretches.length - 1 && <span aria-hidden="true" className="absolute bottom-0 left-[5px] top-4 w-px bg-silver/70" />}
          <span aria-hidden="true" className="absolute left-0 top-[5px] h-[11px] w-[11px] rounded-full border-2 border-plum bg-card" />
          <div className="text-[13px] font-semibold text-ink">{stretch.title}</div>
          {stretch.check && <p className="mt-0.5 text-[13px] leading-relaxed text-ink/85">{stretch.check}</p>}
          {stretch.triggers?.length > 0 && (
            <div className="mt-2 space-y-1.5">
              {stretch.triggers.map((t, j) => (
                <div key={j} className="rounded-lg border border-silver/50 bg-card px-3 py-2">
                  <span className={`inline-block rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold ${TONE[t.kind] || TONE.data}`}>{t.label}</span>
                  {t.when && <p className="mt-1 text-[12px] leading-relaxed text-slate">{t.when}</p>}
                  {t.then && <p className="text-[12px] leading-relaxed text-ink">{t.then}</p>}
                </div>
              ))}
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

import HeroCardActions from "./HeroCardActions";

// A campaign read-out, sized to the same square as an ad in the marquee.
//
// Three bars and one instruction. The bars are the evidence and the sentence is
// the decision, and the sentence is the point: a chart tells a reader how the
// campaign did, which they could get from Meta for free. What they cannot get
// from Meta is what to do next in one line.
//
// Metric names are the plain ones. "Impressions" is the industry word and
// "Views" is the same number at a third the reading age; "CTR" is worse than
// jargon, it is an abbreviation of jargon, and it means clicks. Anyone who knows
// the technical terms still reads these correctly, which is the test a plain
// word has to pass.
//
// Bars are widths, not a chart library. Three divs cannot mislead about scale
// the way a real axis can, and this is illustrative UI on a marketing page — it
// carries no live data and should not pretend to.
export default function HeroAnalysisCard({ title, bars, note }) {
  return (
    // mt-auto on the actions pins them to the bottom, so the card reads
    // evidence, then verdict, then decision. py-4 and gap-2.5 keep all four
    // blocks inside the 205px card a 320px phone gets.
    <div className="flex h-full flex-col gap-2 px-5 py-4">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate">
        {title}
      </p>

      <ul className="flex flex-col gap-2">
        {bars.map((bar) => (
          <li key={bar.label} className="flex items-center gap-2.5">
            <span className="w-12 shrink-0 text-[11px] text-slate">
              {bar.label}
            </span>
            <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-ink/10">
              <span
                className="block h-full rounded-full bg-plum"
                style={{ width: `${bar.pct}%` }}
              />
            </span>
          </li>
        ))}
      </ul>

      {/* The one line that is worth the card. Ink, not slate: it outranks the
          bars above it. */}
      <p className="text-[11px] leading-snug text-ink">{note}</p>

      <HeroCardActions />
    </div>
  );
}

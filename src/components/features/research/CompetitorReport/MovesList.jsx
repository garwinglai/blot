"use client";

/**
 * What to do about it, with each claim declaring how it was reached.
 *
 * ⚠️ COUNTED AND READ ARE DIFFERENT CLAIMS AND THE PAGE SAYS SO. "21 of 21 ads
 * are static" is arithmetic a reader can check against the cards above. "Follow
 * the newest winner, not the oldest" is a judgement about a trajectory. Printing
 * them in the same voice asks the reader to trust both equally, and the second
 * is the one that will occasionally be wrong. `evidence_kind` is a column on the
 * findings table for exactly this reason, so the distinction survives into
 * campaign planning rather than living in a UI convention.
 *
 * ⚠️ THIS REPLACED WinnersList, WHICH SHOWED ONLY THE MODEL'S PATTERNS. The
 * counted findings did not exist as data then. Both kinds render here.
 */
const COUNTED = "counted";

export default function MovesList({ findings = [], businessName }) {
  const shown = findings.filter((f) => f.label);
  if (!shown.length) return null;

  const counted = shown.filter((f) => f.evidence_kind === COUNTED).length;
  const read = shown.length - counted;

  return (
    <section id="research-moves" className="scroll-mt-4 border-t border-silver/20 pt-7">
      <header className="mb-4">
        <h3 className="text-[15px] font-semibold leading-tight text-ink">
          What {businessName || "you"} should take from this
        </h3>
        <p className="mt-1 text-[12.5px] leading-relaxed text-slate">
          {counted > 0 && read > 0
            ? `${counted} of these are counts you can check against the ads. ${read === 1 ? "One is" : `${read} are`} a judgement call, and labelled as one.`
            : counted > 0
              ? "Every one of these is a count you can check against the ads above."
              : "Patterns from the ads that have run longest."}
        </p>
      </header>

      <ul className="space-y-3">
        {shown.map((f, i) => (
          <li key={`${f.kind}-${f.label}-${i}`} className="rounded-xl border border-silver/25 bg-card p-4">
            <p className="text-[13.5px] font-medium leading-snug text-ink">{f.label}</p>
            {f.detail && (
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-slate">{f.detail}</p>
            )}
            {f.applies_to && (
              <p className="mt-2.5 border-t border-silver/20 pt-2.5 text-[12.5px] leading-relaxed text-ink">
                {f.applies_to}
              </p>
            )}
            <span
              className={`mt-3 inline-block rounded font-mono text-[10.5px] font-medium uppercase tracking-[0.1em] ${
                f.evidence_kind === COUNTED
                  ? "bg-plum/10 px-2 py-1 text-plum"
                  : "border border-dashed border-silver/60 px-2 py-1 text-slate"
              }`}
            >
              {f.evidence_kind === COUNTED
                ? `Counted · ${f.numerator} of ${f.denominator}`
                : "A read, not a count"}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

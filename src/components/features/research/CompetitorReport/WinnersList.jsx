"use client";

/**
 * What repeats across the longest-running ads, and what to do about it.
 *
 * ⚠️ THIS IS THE THING SIGNUP BOUGHT. Before an account exists these are walled
 * behind SignupWall's ragged bars and never sent to the browser at all — see
 * toPublicCompetitors, which draws the line server-side. Here they are the whole
 * point: the difference between them and the sections above is observation
 * versus instruction. The brands say what rivals are doing, off ads the owner
 * can go and check. These say what THIS business should do about it.
 *
 * ⚠️ `applies_to` IS OPTIONAL AND ITS ABSENCE IS NOT AN ERROR. The model is asked
 * for a pattern and why it works every time, and for the instruction only when
 * it has one worth giving. A pattern with nothing actionable behind it is still
 * worth reading; an invented action is not.
 */
export default function WinnersList({ winners = [], businessName }) {
  if (!winners.length) return null;

  return (
    <section id="research-winners" className="scroll-mt-4 border-t border-silver/20 pt-7">
      <h3 className="text-[15px] font-semibold leading-tight text-ink">
        What {businessName || "you"} should take from this
      </h3>
      <p className="mt-1 text-[12px] text-slate">
        Patterns from the ads that have run longest.
      </p>

      <ul className="mt-4 space-y-4">
        {winners.map((w, i) => (
          <li
            key={w.pattern || i}
            className="rounded-xl border border-silver/25 bg-card p-4"
          >
            <p className="text-[13.5px] font-medium leading-snug text-ink">{w.pattern}</p>
            {w.why && (
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-slate">{w.why}</p>
            )}
            {/* The instruction reads as a different kind of sentence from the
                observation above it, so it gets a rule rather than a label. A
                heading here would be three words of chrome per card. */}
            {w.applies_to && (
              <p className="mt-3 border-t border-silver/20 pt-3 text-[12.5px] leading-relaxed text-ink">
                {w.applies_to}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

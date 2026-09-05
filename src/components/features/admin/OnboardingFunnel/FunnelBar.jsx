"use client";

/**
 * The five numbers, and the drop between each pair.
 *
 * ⚠️ THE DROP IS THE POINT, NOT THE TOTALS. "142 arrived, 13 gave an email" is
 * two facts you have to do arithmetic on; "91% left without typing anything" is
 * the one that tells you where to spend the week. The counts are still shown,
 * smaller, because a percentage with no denominator behind it is how a funnel
 * built on four people starts sounding authoritative.
 */

const STEPS = [
  { key: "arrived", label: "Opened /start" },
  { key: "gaveEmail", label: "Gave their email" },
  { key: "sawReport", label: "Saw the report" },
  { key: "createdAccount", label: "Created an account" },
  { key: "finishedOnboarding", label: "Finished onboarding" },
];

const pct = (n, of) => (of > 0 ? Math.round((n / of) * 100) : 0);

export default function FunnelBar({ funnel }) {
  const top = funnel.arrived || 0;

  return (
    <>
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
      {STEPS.map((step, i) => {
        const count = funnel[step.key] || 0;
        const previous = i === 0 ? null : funnel[STEPS[i - 1].key] || 0;
        const lost = previous === null ? null : previous - count;

        return (
          <div key={step.key} className="rounded-xl border border-slate/20 px-3 py-3">
            <div className="text-xs text-slate mb-1 truncate" title={step.label}>
              {step.label}
            </div>
            <div className="text-2xl text-ink tabular-nums leading-tight">{count}</div>
            <div className="text-xs text-slate mt-1 tabular-nums">
              {i === 0 ? (
                "everyone below started here"
              ) : lost === 0 ? (
                "nobody dropped here"
              ) : (
                <>
                  {lost} left here
                  <span className="text-slate/60"> · {pct(count, top)}% of all</span>
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>

    {/*
      ⚠️ THE ONE CAVEAT THE LAST NUMBER NEEDS, SAID ONCE, WHERE THE NUMBER IS.
      onboarding_completed was set by hand on accounts that never finished, so
      "finished" here is derived from businessConfirmed instead. Without this
      line the two numbers disagree with the Users tab and nobody can tell which
      is wrong. See describeAccount in lib/admin/leadFunnel.js.
    */}
    {funnel.markedByHand > 0 && (
      <p className="text-xs text-slate mt-3 mb-8">
        {funnel.markedByHand} account{funnel.markedByHand === 1 ? " is" : "s are"} marked
        complete in the database but never confirmed their business — they were
        unstranded by hand when /onboarding was retired. They are counted as not
        finished here, and they are in &ldquo;To chase&rdquo; below.
      </p>
    )}
    {funnel.markedByHand === 0 && <div className="mb-8" />}
    </>
  );
}

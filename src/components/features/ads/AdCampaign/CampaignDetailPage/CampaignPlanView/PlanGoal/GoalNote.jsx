/**
 * Where these numbers came from, and what they are not.
 *
 * ⚠️ OWNER'S RULE 2026-09-22: the plan must say out loud that this is an estimate of how
 * it plays out if everything goes to plan, that the inputs are industry benchmarks, and
 * that the real values arrive with the test. Without it a projected profit reads as a
 * promise — and on a `category_estimate` plan the page was showing no caveat at all,
 * because the old one was gated on a confidence of "low" while these plans sit at
 * "moderate".
 */
export default function GoalNote({ goal }) {
  const { basisPlain, profitIsUnanswerable, resultNoun } = goal;
  return (
    <>
      <p className="mt-5 rounded-[5px] bg-sand px-4 py-3.5 text-[13px] leading-relaxed text-ink">
        <span className="font-semibold">This is an estimate of how it plays out if everything goes to plan.</span>{" "}
        {basisPlain
          ? `The numbers come from ${basisPlain}.`
          : "The numbers come from published industry benchmarks, not your account."}{" "}
        Your real ones replace them once the ads have actually run, and they will be different.
      </p>
      {profitIsUnanswerable && (
        <p className="mt-4 border-t border-silver/50 pt-4 text-[13px] leading-relaxed text-slate">
          <span className="font-semibold text-ink">We cannot tell you whether this makes money.</span>{" "}
          A {resultNoun} is not a sale, so there is nothing to compare the cost against. If you want this
          judged on profit, tell us what a {resultNoun} is worth to you, or run it as a sales campaign instead.
        </p>
      )}
    </>
  );
}

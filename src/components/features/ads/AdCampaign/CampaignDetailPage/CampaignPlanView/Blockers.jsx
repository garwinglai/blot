import { readPlanBlockers } from "@/lib/ads/plan/readPlanBlockers";

/**
 * What to fix before this campaign spends, and what it was built without.
 *
 * ⚠️ BLOT HAS WRITTEN THESE SINCE THE STRATEGY STEP AND NOTHING EVER DREW THEM. Live plans carry
 * three real blockers and two open questions each: a price seven screens down the page, a phone
 * load of 4.4 seconds, an ad gallery that renders as empty boxes. The strategy prompt calls them
 * "what they act on", the analyzer reads them back later to see what the campaign launched
 * without, and the owner could not see one of them.
 *
 * ⚠️ PROBLEM ON THE LEFT, FIX ON THE RIGHT, AND BOTH IN EVERY ROW. Either half alone is useless:
 * a problem with no fix is a complaint, and a fix with no problem is an instruction the owner
 * cannot weigh against anything.
 */
export default function Blockers({ planData }) {
  const read = readPlanBlockers(planData);
  if (!read) return null;
  const { blockers, openQuestions } = read;

  return (
    <>
      {blockers.length > 0 && (
        <section className="mt-7">
          <h2 className="text-[13px] font-semibold text-ink">
            Fix before this can launch
            <span className="ml-1.5 font-normal tabular-nums text-slate">{blockers.length}</span>
          </h2>
          <ul className="mt-3 overflow-hidden rounded-lg border border-silver/60">
            {blockers.map((b) => (
              <li
                key={b.problem}
                className="grid gap-2 border-b border-silver/60 px-4 py-3 last:border-b-0 @min-[560px]:grid-cols-2 @min-[560px]:gap-5"
              >
                <span className="text-[13px] font-medium leading-relaxed text-ink">{b.problem}</span>
                <span className="text-[13px] leading-relaxed text-slate">{b.fix}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {openQuestions.length > 0 && (
        <section className="mt-7">
          <h2 className="text-[13px] font-semibold text-ink">What I still do not know</h2>
          <p className="mt-1 text-[12px] leading-relaxed text-slate">
            I built the plan without these. Each one would change it.
          </p>
          <ul className="mt-3 flex flex-col gap-3">
            {openQuestions.map((q) => (
              <li key={q.missing} className="border-l-2 border-silver pl-3.5">
                <p className="text-[13px] font-medium text-ink">{q.missing}</p>
                <p className="mt-0.5 text-[12.5px] leading-relaxed text-slate">{q.changes}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

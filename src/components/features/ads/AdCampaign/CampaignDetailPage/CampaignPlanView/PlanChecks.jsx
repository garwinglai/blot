"use client";

import { readPlanMilestones } from "@/lib/ads/plan/readPlanMilestones";

/**
 * When each thing becomes knowable, as a strip rather than a table.
 *
 * ⚠️ IT PROMISES NOTHING ABOUT A GIVEN DAY, AND THAT IS THE WHOLE CONSTRAINT. Blot checks
 * every morning now, so the page can say the checking happens; what it cannot say is what
 * any one check will find. So every day here reads "about day 7", never "DAY 7", and the
 * line above says results decide the call. An earlier version of this page listed "Day 1
 * launch check, Day 7 first read, Day 14 decision" as though something performed them on
 * those dates, which nothing did.
 *
 * ⚠️ THE MIDDLE FACT IS THE FIXED ONE. "10 leads" is true whatever anyone spends; the day
 * is worked out from this budget and moves when it moves. That ordering replaced a calendar
 * that knew only the campaign's length, so every 30-day plan promised a decision on day 14.
 *
 * ⚠️ A ROW PAST THE WINDOW STAYS, MARKED. It is the most useful line on a thin plan, and
 * hiding it is what let the page promise a call it could not make.
 */
export default function PlanChecks({ planData }) {
  const m = readPlanMilestones(planData);
  if (!m?.rows?.length) return null;

  return (
    <>
      <div className="mt-4 grid grid-cols-4 gap-x-5 gap-y-6 @max-[620px]:grid-cols-2">
        {m.rows.map((r) => (
          <div key={r.key} className="flex flex-col gap-1">
            <p
              className={`text-[11.5px] font-semibold uppercase tracking-[0.04em] tabular-nums ${
                r.state === "past_window" ? "text-amber-deep" : "text-slate"
              }`}
            >
              {r.day === 1 ? "Day 1" : `About day ${r.day}`}
            </p>
            <p className="text-[13.5px] leading-snug text-ink">{r.learn}</p>
            <p className="text-[12px] leading-relaxed text-slate">
              {r.state === "past_window" ? `takes ${r.takes}, more than this run has` : `takes ${r.takes}`}
            </p>
          </div>
        ))}
      </div>
      <p className="mt-5 max-w-[68ch] text-[12.5px] leading-relaxed text-slate">
        Blot monitors this campaign every morning once it is live. These days are worked out from your budget and
        the cost we are aiming for, so they move if either does. What gets decided depends on
        what the numbers show, not on the date.
      </p>
    </>
  );
}

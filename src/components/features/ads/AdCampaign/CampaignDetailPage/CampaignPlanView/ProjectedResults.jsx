"use client";

import { readPlanFunnel } from "@/lib/ads/plan/readPlanFunnel";
import { T_ROW, T_SUB, T_LABEL } from "./planType";

/**
 * What the budget is projected to buy, down the customer journey.
 *
 * ⚠️ THE BAR IS THE RATE, NOT THE COUNT, BECAUSE A COUNT FUNNEL IS UNREADABLE HERE. The stages
 * span 83,333 views to 15 signups — four orders of magnitude — so bars drawn to the counts make
 * every step after the first an invisible sliver. What the owner is actually reading is how much
 * of each step carries into the next, and that is what is drawn: the rate, against the published
 * band it has to live inside.
 *
 * ⚠️ THE NUMBERS RECONCILE DOWN THE COLUMN. See readPlanFunnel for why the last rate is derived
 * from the two rows above it rather than quoted from its band.
 */
export default function ProjectedResults({ planData }) {
  const f = readPlanFunnel(planData);
  if (!f) return null;

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse" style={{ minWidth: "28rem" }}>
        <thead>
          <tr>
            <th scope="col" className={`pb-2.5 pr-4 text-left ${T_LABEL}`}>Step</th>
            <th scope="col" className={`pb-2.5 pr-4 text-right ${T_LABEL}`}>How many</th>
            <th scope="col" className={`pb-2.5 text-left ${T_LABEL}`}>Carries through</th>
          </tr>
        </thead>
        <tbody className="[&>tr]:border-t [&>tr]:border-silver/35">
          {f.rows.map((r) => (
            <tr key={r.key}>
              <td className={`py-3 pr-4 align-middle ${T_ROW} ${r.isResult ? "font-semibold" : ""}`}>{r.label}</td>
              <td className={`py-3 pr-4 text-right align-middle tabular-nums ${T_ROW} ${r.isResult ? "font-semibold" : ""}`}>
                {r.count.toLocaleString("en-US")}
              </td>
              <td className="py-3 align-middle">
                {r.of ? (
                  <div className="flex items-center gap-3">
                    <Carry pct={pctOf(r.of)} />
                    <span className={`whitespace-nowrap tabular-nums ${T_SUB}`}>
                      {r.of}
                      {r.band && <span className="text-silver"> · normal {r.band}</span>}
                    </span>
                  </div>
                ) : (
                  <span className={T_SUB}>everyone the budget reaches</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The share that carries into the next step, on a fixed 0-100 track so the rows compare. */
function Carry({ pct }) {
  if (pct == null) return null;
  return (
    <span className="hidden h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-silver/30 @min-[440px]:block" aria-hidden="true">
      <span className="block h-full rounded-full bg-plum" style={{ width: `${Math.max(2, Math.min(100, pct))}%` }} />
    </span>
  );
}

const pctOf = (s) => { const m = /^([\d.]+)%/.exec(s || ""); return m ? Number(m[1]) : null; };

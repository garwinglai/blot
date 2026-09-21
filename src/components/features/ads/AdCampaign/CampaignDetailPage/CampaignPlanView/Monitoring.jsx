import { readMonitoringPlan } from "@/lib/ads/plan/readCampaignStrategy";
import PlanTable, { CELL, MUTED } from "./PlanTable";
import { CATEGORY } from "./planTones";

/**
 * The Monitoring plan: each check this campaign is judged on, what trips it, and what
 * Blot recommends when it does.
 *
 * `deriveWatchConditions` is the single source of truth for a plan's decision points,
 * and "Trips when" is the condition's own sentence, thresholds included.
 *
 * ⚠️ WHAT EVALUATES THESE CHANGED IN THE 2026-09 CLEANUP. The nightly
 * `monitor-campaign-plans` cron that swept every live plan is gone; monitoring is now
 * the owner's own scheduler, set per campaign. So this table is the standard the
 * campaign is held to, not proof that something is watching it right now — a campaign
 * with no schedule is one nobody is checking. Keep that true in the copy around it.
 *
 * The recommendation is plum because it is Blot's part. The check decides nothing:
 * it notices, and tells you.
 */
export default function Monitoring({ planData }) {
  const rows = readMonitoringPlan(planData);
  if (!rows.length) return null;

  return (
    <PlanTable
      head={[{ label: "Check", className: "w-[26%]" }, { label: "Trips when", className: "w-[40%]" }, { label: "Blot recommends" }]}
      minWidth="36rem"
    >
      {rows.map((r) => {
        const cat = CATEGORY[r.category] || CATEGORY.schedule;
        return (
          <tr key={r.key}>
            <td className={CELL}>
              <p className="font-medium">{r.name}</p>
              <p className={`mt-0.5 inline-flex items-center gap-1.5 text-[11.5px] font-medium ${MUTED}`}>
                <span aria-hidden="true" className={`h-[7px] w-[7px] rounded-full ${cat.tone}`} />
                {cat.label}
              </p>
            </td>
            <td className={`${CELL} ${MUTED}`}>{r.trips}</td>
            <td className={`${CELL} text-plum`}>{r.recommends}</td>
          </tr>
        );
      })}
    </PlanTable>
  );
}

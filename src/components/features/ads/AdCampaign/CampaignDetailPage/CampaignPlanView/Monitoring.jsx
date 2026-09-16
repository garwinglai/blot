import { readMonitoringPlan } from "@/lib/ads/plan/readCampaignStrategy";
import PlanTable, { CELL, MUTED } from "./PlanTable";
import { CATEGORY } from "./planTones";

/**
 * The Monitoring plan: each check the daily monitor runs, what trips it, and what
 * Blot recommends when it does.
 *
 * ⚠️ Not aspirational. `deriveWatchConditions` is the single source of truth for a
 * plan's decision points, and `/api/cron/monitor-campaign-plans` evaluates them every
 * morning. "Trips when" is the condition's own sentence, thresholds included.
 *
 * The recommendation is plum because it is Blot's part. The monitor decides nothing:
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

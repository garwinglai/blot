import { readRoadmap } from "@/lib/ads/plan/readCampaignStrategy";
import RoadmapTimeline from "./RoadmapTimeline";
import PlanTable, { CELL, MUTED } from "./PlanTable";
import { PhaseSwatch } from "./planTones";

/**
 * The Timeline: the phases drawn to scale, then every checkpoint as a row.
 *
 * ⚠️ Day ranges are the real flight, not a house arc. Phases and checkpoints both come
 * off `game_plan.checkpoints`, the days Blot actually committed to looking.
 *
 * The bar carries where the checkpoints fall and the table carries what each one is,
 * so neither repeats the other. A plan with no checkpoints pins the phase boundaries.
 */
export default function Roadmap({ planData }) {
  const map = readRoadmap(planData);
  if (!map) return null;

  const pinDays = map.checkpoints.length
    ? map.checkpoints.map((c) => c.day)
    : map.phases.flatMap((p) => [p.from, p.to]);

  return (
    <>
      <RoadmapTimeline phases={map.phases} durationDays={map.durationDays} pinDays={pinDays} />
      {map.checkpoints.length > 0 && (
        <PlanTable
          head={[{ label: "Day", className: "w-[5.5rem]" }, { label: "Checkpoint", className: "w-[11rem]" }, { label: "What Blot checks" }]}
        >
          {map.checkpoints.map((c) => (
            <tr key={c.key}>
              <td className={`${CELL} whitespace-nowrap tabular-nums`}>
                <span className="inline-flex items-center gap-2"><PhaseSwatch phase={c.phase} />Day {c.day}</span>
              </td>
              <td className={`${CELL} font-medium`}>{c.name}</td>
              <td className={`${CELL} ${MUTED}`}>{c.check}</td>
            </tr>
          ))}
        </PlanTable>
      )}
    </>
  );
}

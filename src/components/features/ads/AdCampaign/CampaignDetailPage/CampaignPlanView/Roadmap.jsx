import { readRoadmap } from "@/lib/ads/plan/readCampaignStrategy";
import RoadmapTimeline from "./RoadmapTimeline";

/**
 * The shape of the run: the phases, drawn to scale.
 *
 * ⚠️ THE CHECKPOINT TABLE THAT USED TO SIT HERE IS GONE. It listed "Day 1 launch check,
 * Day 7 first read, Day 14 decision" as though something performed them on those days.
 * Nothing does: monitoring is opt-in and runs on the owner's own cadence, so a plan can
 * never honestly promise a day. It also repeated what the Monitoring section says. What
 * an owner actually wanted from it — when will I know something — is the Milestones
 * table, whose days come off the budget rather than the calendar.
 *
 * Phase boundaries still come from `game_plan.checkpoints`, which is the one thing those
 * fixed days are good for: marking where the arc turns.
 */
export default function Roadmap({ planData }) {
  const map = readRoadmap(planData);
  if (!map) return null;
  // The ticks mark where the phases turn. They used to mark checkpoint days, which drew a
  // schedule nobody keeps.
  const pinDays = map.phases.flatMap((p) => [p.from, p.to]);
  return <RoadmapTimeline phases={map.phases} durationDays={map.durationDays} pinDays={pinDays} />;
}

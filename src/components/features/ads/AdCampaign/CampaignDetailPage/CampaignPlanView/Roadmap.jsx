"use client";

import { readRoadmap } from "@/lib/ads/plan/readCampaignStrategy";
import RoadmapTimeline from "./RoadmapTimeline";

/**
 * The plan as phases: test, read, back the winners.
 *
 * ⚠️ Day ranges are the real flight, not a house arc. Phases come off
 * `game_plan.checkpoints`, the days Blot actually committed to looking.
 *
 * One representation of the sequence: the timeline figure carries the shape,
 * the list below carries the words. Don't duplicate the shape into the list.
 */
export default function Roadmap({ planData }) {
  const map = readRoadmap(planData);
  if (!map) return null;

  return (
    <>
      <RoadmapTimeline phases={map.phases} />
      <ol className="space-y-6">
        {map.phases.map((p) => (
          <li key={p.key} className="grid grid-cols-[1fr] gap-1">
            <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.13em] text-slate">
              {p.from === p.to ? `Day ${p.to}` : `Days ${p.from} to ${p.to}`}
            </p>
            <p className="text-[15px] font-medium leading-snug text-ink">{p.title}</p>
            <p className="max-w-[58ch] text-[13px] leading-relaxed text-slate">{p.detail}</p>
          </li>
        ))}
      </ol>
    </>
  );
}

/**
 * Signal 5: Segment Efficiency — CPA across breakdowns vs average.
 * Wasteful: CPA > 1.5x average. High-performing: CPA < 0.5x average.
 */

import { SEGMENT_THRESHOLDS, classifySegmentCPA, hasMinimumData } from "@/playbooks/segmentEfficiencyPlaybook";

export function scoreSegment(breakdownRows, avgCPACents, breakEvenCPACents) {
  if (!breakdownRows || breakdownRows.length === 0) {
    return { signal: "segment", status: "insufficient_data", wasteful: [], highPerforming: [] };
  }

  const referenceCPA = breakEvenCPACents || avgCPACents;
  if (!referenceCPA || referenceCPA <= 0) {
    return { signal: "segment", status: "insufficient_data", wasteful: [], highPerforming: [] };
  }

  // Group by breakdown_type + breakdown_value
  const segments = {};
  for (const row of breakdownRows) {
    const key = `${row.breakdown_type}:${row.breakdown_value}`;
    if (!segments[key]) segments[key] = { ...row, spend_cents: 0, impressions: 0, conversions: 0 };
    segments[key].spend_cents += row.spend_cents || 0;
    segments[key].impressions += row.impressions || 0;
    segments[key].conversions += row.conversions || 0;
  }

  const wasteful = [];
  const highPerforming = [];

  for (const [key, seg] of Object.entries(segments)) {
    if (!hasMinimumData(seg.conversions, seg.impressions)) continue;
    const segCPA = seg.conversions > 0 ? Math.round(seg.spend_cents / seg.conversions) : Infinity;
    const classification = classifySegmentCPA(segCPA, referenceCPA);

    const entry = {
      breakdownType: seg.breakdown_type,
      breakdownValue: seg.breakdown_value,
      cpaCents: segCPA,
      ratio: segCPA / referenceCPA,
    };

    if (classification === "critical" || classification === "watch") wasteful.push(entry);
    else if (classification === "efficient") highPerforming.push(entry);
  }

  let status = "efficient";
  if (wasteful.length > 0 && highPerforming.length > 0) status = "mixed";
  else if (wasteful.length > 0) status = "wasteful";

  return { signal: "segment", status, wasteful, highPerforming };
}

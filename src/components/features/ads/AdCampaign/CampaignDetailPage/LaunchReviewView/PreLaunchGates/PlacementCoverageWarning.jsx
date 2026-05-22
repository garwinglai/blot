"use client";

import GateRow from "./GateRow";

/**
 * Soft warning row for placement coverage. When the cohort lacks an
 * aspect ratio Meta serves, expand the row body to show:
 *   - List of missing placements
 *   - Estimated inventory loss percentage
 *
 * Launch is NOT blocked — Meta's auto-crop covers some of the gap.
 * This warning surfaces the risk so the user can make a call.
 */
export default function PlacementCoverageWarning({ gate }) {
  if (!gate) return null;
  return (
    <GateRow {...gate}>
      {!gate.ok && gate.meta?.missingPlacements?.length > 0 && (
        <ul className="mt-2 text-[11px] text-slate space-y-0.5">
          {gate.meta.missingPlacements.map((p) => (
            <li key={p.id} className="flex items-center gap-2">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-500" />
              {p.label} — ~{Math.round((p.inventory_share || 0) * 100)}% of inventory
            </li>
          ))}
        </ul>
      )}
    </GateRow>
  );
}

"use client";

import { ANGLE_TYPES } from "@/lib/ads/angleTypes";
import AngleRow from "./AngleRow";

/**
 * One ad set: header (audience label) + one AngleRow per experiment. The
 * audience label is derived from the ad set's role:
 *   - prospecting → "Audience Meta+"  (Meta Advantage+ does the targeting)
 *   - retention   → "Past customers"
 *   - other       → ad set name
 */
function audienceLabel(adSet) {
  if (adSet?.role === "prospecting") return "Audience Meta+ — Meta finds your buyers";
  if (adSet?.role === "retention") return "Past customers — re-engagement";
  return adSet?.name || adSet?.role || "Audience";
}

export default function AdSetSection({
  adSet,
  experiments,
  generatedAds,
  onAssign,
  onUnassign,
}) {
  const adSetIdLocal = adSet.ad_set_id_local || `local_${adSet.role || "default"}`;
  return (
    <section className="border border-slate/15 rounded-lg bg-paper/60 overflow-hidden">
      <header className="px-4 py-2.5 border-b border-slate/10 bg-slate/5">
        <p className="text-[11px] text-slate/60 uppercase tracking-wide">Ad set</p>
        <p className="text-[14px] font-semibold text-ink">{audienceLabel(adSet)}</p>
      </header>
      <div className="divide-y divide-slate/10">
        {experiments.length === 0 ? (
          <p className="px-4 py-3 text-[12px] text-apricot">
            No angles generated. Click "Approve plan" again or contact support.
          </p>
        ) : (
          experiments.map((exp) => {
            const angleName = ANGLE_TYPES[exp.angle_id]?.name || exp.angle_id || "Angle";
            const assigned = generatedAds.filter(
              (ad) => ad.experiment_id === exp.id && ad.metadata?.ad_set_id_local === adSetIdLocal,
            );
            return (
              <AngleRow
                key={exp.id}
                angleName={angleName}
                experimentId={exp.id}
                adSetIdLocal={adSetIdLocal}
                assignedAds={assigned}
                onAssign={onAssign}
                onUnassign={onUnassign}
              />
            );
          })
        )}
      </div>
    </section>
  );
}

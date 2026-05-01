"use client";

import FindingCard from "./FindingCard";

// Renders per-ad findings (fatigue, meta_starvation, quality_ranking) below
// the campaign-level findings. Groups by ad_id so the user sees all signals
// for each ad together rather than scattered across the queue. Master §12
// hybrid model — campaign-level cluster on top, per-ad block below.
export default function PerAdFindingsPanel({ perAdFindings = [] }) {
  if (!perAdFindings.length) return null;

  const byAd = new Map();
  for (const f of perAdFindings) {
    const adId = f.signal_data?.ad_id || f.finding?.contributing_ads?.[0] || "unknown";
    if (!byAd.has(adId)) byAd.set(adId, []);
    byAd.get(adId).push(f);
  }

  return (
    <div className="space-y-4 mt-4">
      <p className="text-[12px] font-medium text-ink/65">Per-ad signals</p>
      {[...byAd.entries()].map(([adId, findings]) => (
        <div key={adId} className="space-y-2">
          <p className="text-[11px] font-medium text-ink/55 tabular-nums">Ad · {adId}</p>
          <div className="space-y-2 pl-3 border-l border-slate/15">
            {findings.map((f) => (
              <FindingCard key={f.stable_id} finding={f} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

"use client";

import { TrendChart } from "@/components/features/ads/AdCampaign/CampaignDetailPage/shared";

// Three ad sets × 14 days of transform-shaped daily rows. Deterministic so the
// preview is stable (no random), with a gentle wobble so lines diverge.
const ADSETS = [
  { id: "as1", name: "Lookalike 1%", base: 4200, ctr: 1.9, roas: 3.1 },
  { id: "as2", name: "Interests: Fitness", base: 2600, ctr: 1.4, roas: 2.2 },
  { id: "as3", name: "Broad", base: 1800, ctr: 1.1, roas: 1.6 },
];

function toISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function genRows() {
  const rows = [];
  const today = new Date();
  for (let d = 0; d < 14; d++) {
    // Last 14 days ending today, so the rows line up with the chart's window.
    const date = toISO(new Date(today.getFullYear(), today.getMonth(), today.getDate() - (13 - d)));
    ADSETS.forEach((a, ai) => {
      const wobble = 1 + 0.25 * Math.sin((d + ai * 2) * 0.7);
      const spend = Math.round(a.base * wobble); // cents
      const impressions = Math.round((spend / 100) * 180);
      const clicks = Math.round(impressions * (a.ctr / 100));
      const purchases = Math.max(0, Math.round(clicks * 0.06 * wobble));
      rows.push({
        dateStart: date,
        adsetId: a.id,
        adsetName: a.name,
        spend,
        impressions,
        clicks,
        ctr: a.ctr * wobble,
        frequency: 1 + 0.04 * d,
        purchaseRoas: [{ value: (a.roas * wobble).toFixed(2) }],
        actions: [
          { action_type: "link_click", value: String(clicks) },
          { action_type: "purchase", value: String(purchases) },
        ],
      });
    });
  }
  return rows;
}

const ROWS = genRows();

export default function TrendPreview() {
  return (
    <div className="max-w-2xl mx-auto px-6 py-10 space-y-8">
      <header className="space-y-1">
        <p className="text-[11px] uppercase tracking-[0.15em] text-slate/70">/design-preview/trend</p>
        <h1 className="text-2xl font-semibold text-ink tracking-tight">TrendChart</h1>
        <p className="text-sm text-slate">14-day daily trend — one line per ad set, switch the metric.</p>
      </header>

      <TrendChart level="adset" rows={ROWS} defaultGranularity="days" defaultOpen />
    </div>
  );
}

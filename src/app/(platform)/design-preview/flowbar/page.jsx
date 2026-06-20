"use client";

import { FlowBar } from "@/components/features/ads/AdCampaign/CampaignDetailPage/shared";

// Real transform-shaped insights so the preview matches production data.
const SALES = {
  impressions: 120000,
  reach: 84000,
  clicks: 2160,
  conversions: 93,
  actions: [
    { action_type: "link_click", value: "2160" },
    { action_type: "landing_page_view", value: "1685" },
    { action_type: "add_to_cart", value: "152" },
    { action_type: "purchase", value: "93" },
  ],
};

const LEADS = {
  impressions: 64000,
  reach: 41000,
  clicks: 1180,
  conversions: 74,
  actions: [
    { action_type: "link_click", value: "1180" },
    { action_type: "landing_page_view", value: "910" },
    { action_type: "lead", value: "74" },
  ],
};

function Card({ label, insights, objective }) {
  return (
    <article className="rounded-xl border border-slate/10 bg-card/50 p-5">
      <p className="text-[10px] uppercase tracking-wide text-slate/60 mb-4">{label}</p>
      <FlowBar insights={insights} objective={objective} />
    </article>
  );
}

export default function FlowBarPreview() {
  return (
    <div className="max-w-xl mx-auto px-6 py-10 space-y-8">
      <header className="space-y-1">
        <p className="text-[11px] uppercase tracking-[0.15em] text-slate/70">/design-preview/flowbar</p>
        <h1 className="text-2xl font-semibold text-ink tracking-tight">FlowBar</h1>
        <p className="text-sm text-slate">Conversion funnel — rate between stages.</p>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card label="Lookalike 1% — Sales" insights={SALES} objective="Conversions" />
        <Card label="Interests — Lead Gen" insights={LEADS} objective="Lead Generation" />
      </div>
    </div>
  );
}

// Mock data for the Report funnel-section redesign preview. Numbers are realistic
// (the leads set mirrors the dogfooded campaign: 6,912 impr → 420 clicks → 235
// LPV → 66 leads, $7.68/lead) but invented — not ground truth for analysis.
//
// Shape is what a redesigned funnel section would consume:
//   kpis        — the 3 headline numbers, each with a direction arrow
//   result      — the one metric that matters over time (sparkline + target)
//   funnel      — ordered stages; `rate` is the conversion FROM the prior stage,
//                 `series` is that rate over the last 14 days (per-stage trend)
//   adSets      — per-ad-set breakdown for "who's carrying / dragging it"

export const FIXTURES = {
  leads: {
    objectiveLabel: "Leads",
    revenue: false,
    window: "last 14 days",
    kpis: [
      { label: "Cost per lead", value: "$7.68", arrow: "▼", tone: "good", sub: "18% better than last week" },
      { label: "Leads", value: "66", arrow: "", tone: "flat", sub: "this period" },
      { label: "Lead rate", value: "15.7%", arrow: "▲", tone: "good", sub: "of clicks" },
    ],
    result: {
      label: "Cost per lead",
      value: "$7.68",
      delta: "▼ 18% vs last week",
      tone: "good",
      target: 10,
      targetLabel: "target $10",
      series: [10.2, 9.8, 11.0, 9.2, 8.9, 8.4, 8.8, 8.1, 7.9, 8.0, 7.6, 7.7, 7.5, 7.68],
    },
    funnel: [
      { key: "impressions", label: "Impressions", count: 6912, rate: null },
      { key: "clicks", label: "Clicks", count: 420, rate: 0.061, transition: "click rate", bench: 0.01, status: "ok", series: [0.052, 0.058, 0.055, 0.06, 0.059, 0.062, 0.061] },
      { key: "lpv", label: "Landing page views", count: 235, rate: 0.56, transition: "reach the page", bench: 0.8, status: "low", series: [0.72, 0.7, 0.66, 0.63, 0.6, 0.58, 0.56] },
      { key: "leads", label: "Leads", count: 66, rate: 0.28, transition: "become a lead", bench: 0.08, status: "ok", series: [0.22, 0.24, 0.25, 0.26, 0.27, 0.28, 0.28] },
    ],
    bottleneck: "lpv",
    adSets: [
      { name: "Lookalike 1% buyers", spendPct: 45, metric: "$5.90", unit: "per lead", arrow: "▼", tone: "good", status: "Active" },
      { name: "All Audience", spendPct: 35, metric: "$7.68", unit: "per lead", arrow: "", tone: "flat", status: "Learning" },
      { name: "Broad 25-54", spendPct: 20, metric: "$12.40", unit: "per lead", arrow: "▲", tone: "bad", status: "Active" },
    ],
  },

  sales: {
    objectiveLabel: "Sales",
    revenue: true,
    window: "last 14 days",
    kpis: [
      { label: "Return on ad spend", value: "2.4x", arrow: "▲", tone: "good", sub: "12% vs last week" },
      { label: "Cost per purchase", value: "$38", arrow: "▼", tone: "good", sub: "per sale" },
      { label: "Buy rate", value: "1.8%", arrow: "", tone: "flat", sub: "of clicks" },
    ],
    result: {
      label: "Return on ad spend",
      value: "2.4x",
      delta: "▲ 12% vs last week",
      tone: "good",
      target: 2.0,
      targetLabel: "break-even 2.0x",
      series: [1.8, 1.9, 2.1, 1.7, 2.0, 2.2, 2.1, 2.3, 2.2, 2.4, 2.3, 2.5, 2.4, 2.4],
    },
    funnel: [
      { key: "impressions", label: "Impressions", count: 120000, rate: null },
      { key: "clicks", label: "Clicks", count: 2160, rate: 0.018, transition: "click rate", bench: 0.01, status: "ok", series: [0.015, 0.016, 0.017, 0.018, 0.018, 0.019, 0.018] },
      { key: "lpv", label: "Landing page views", count: 1685, rate: 0.78, transition: "reach the page", bench: 0.8, status: "ok", series: [0.8, 0.79, 0.78, 0.79, 0.78, 0.77, 0.78] },
      { key: "atc", label: "Add to cart", count: 152, rate: 0.09, transition: "add to cart", bench: 0.1, status: "low", series: [0.12, 0.11, 0.1, 0.1, 0.09, 0.09, 0.09] },
      { key: "checkout", label: "Checkout started", count: 121, rate: 0.8, transition: "start checkout", bench: 0.5, status: "ok", series: [0.78, 0.79, 0.8, 0.81, 0.8, 0.8, 0.8] },
      { key: "purchases", label: "Purchases", count: 93, rate: 0.77, transition: "complete", bench: 0.4, status: "ok", series: [0.7, 0.72, 0.74, 0.75, 0.76, 0.77, 0.77] },
    ],
    bottleneck: "atc",
    adSets: [
      { name: "Lookalike 2% purchasers", spendPct: 50, metric: "3.1x", unit: "return", arrow: "▲", tone: "good", status: "Active" },
      { name: "Retargeting 30d", spendPct: 30, metric: "2.6x", unit: "return", arrow: "", tone: "flat", status: "Active" },
      { name: "Broad interest", spendPct: 20, metric: "1.4x", unit: "return", arrow: "▼", tone: "bad", status: "Active" },
    ],
  },
};

export const TONE_CLASS = {
  good: "text-emerald-600",
  bad: "text-red-500",
  flat: "text-slate/50",
  low: "text-apricot",
  ok: "text-emerald-600",
};

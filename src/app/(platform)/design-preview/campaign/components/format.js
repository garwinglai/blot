export function fmtCurrency(cents, opts = {}) {
  if (cents == null) return "—";
  const dollars = cents / 100;
  return `$${dollars.toLocaleString("en-US", {
    minimumFractionDigits: opts.decimals ?? 0,
    maximumFractionDigits: opts.decimals ?? 0,
  })}`;
}

export function fmtPct(pct, decimals = 1) {
  if (pct == null) return "—";
  return `${pct.toFixed(decimals)}%`;
}

export function fmtInt(n) {
  if (n == null) return "—";
  return n.toLocaleString("en-US");
}

const TIER_TONES = {
  good: { dot: "bg-emerald-500", text: "text-emerald-700", label: "Performing" },
  watch: { dot: "bg-amber-500", text: "text-amber-700", label: "Watch" },
  warning: { dot: "bg-apricot", text: "text-apricot", label: "Warning" },
  critical: { dot: "bg-red-500", text: "text-red-600", label: "Underperforming" },
  learning: { dot: "bg-slate/50", text: "text-slate", label: "Learning" },
};

export function tierTone(tier) {
  return TIER_TONES[tier] || TIER_TONES.learning;
}

export function primaryMetric(campaign) {
  const o = campaign.objective;
  const i = campaign.insights;
  if (o === "Lead Generation") return { label: "Cost per lead", valueCents: i.cplCents, target: campaign.targets?.cplCents };
  if (o === "Conversions") return { label: "Cost per purchase", valueCents: i.cpaCents, target: campaign.targets?.cpaCents };
  if (o === "Traffic") return { label: "Cost per click", valueCents: i.cpcCents, target: null };
  return { label: "CPM", valueCents: i.cpmCents, target: null };
}

"use client";

import { useState } from "react";
import ConfidenceLabel from "./ConfidenceLabel";
import BandSourceDrillIn from "./BandSourceDrillIn";
import { computeStageSeverity } from "./severity";

// Stage-label dictionary per master Section 5 funnel taxonomy. Plain
// language; the underlying band.stage stays the canonical id.
const STAGE_LABEL = {
  impression: "Impressions",
  hook: "Hook (3-sec view)",
  click: "Outbound clicks",
  lpv: "Landing page views",
  atc: "Add to cart",
  purchase: "Purchase",
};

function fmtPctRange(low, high) {
  if (low == null || high == null) return "—";
  // Adapt precision to the magnitude of the range so a 1.4–1.8% band doesn't
  // collapse into "1–2%" (uninformative). Sub-1% gets two decimals; 1–5%
  // gets one decimal; ≥5% rounds to integer (the half-percent isn't material
  // at that scale).
  const max = Math.max(low, high);
  const fmt = max < 1
    ? (v) => v.toFixed(2)
    : max < 5
      ? (v) => v.toFixed(1)
      : (v) => String(Math.round(v));
  return `${fmt(low)}–${fmt(high)}%`;
}

function fmtCount(n) {
  if (n == null) return "";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString();
}

function fmtCountRange(low, high) {
  if (low == null || high == null) return "—";
  return `${fmtCount(low)}–${fmtCount(high)}`;
}

// Per-stage row used by FunnelChart (v5 path) and BandSourceDrillIn.
// `funnelState` (Phase F): the analyzer's per-stage state for this band.
// When present, the actuals column shows observed_pct and the row gets a
// severity-colored left border (master §20 severity coloring).
const SEVERITY_BORDER = {
  ok: "border-l-2 border-emerald-500/60",
  watch: "border-l-2 border-amber-500/60",
  warn: "border-l-2 border-apricot/60",
  critical: "border-l-2 border-rose-500/70",
  info_above: "border-l-2 border-plum/60",
  unmeasured: "",
};

export default function FunnelBandRow({ band, perAdSetBands, funnelState }) {
  const [open, setOpen] = useState(false);
  if (!band) return null;
  const observed_pct = funnelState?.observed_pct ?? null;
  const requires_met = funnelState ? funnelState.state !== "insufficient_signal" : undefined;
  const severity = computeStageSeverity({
    observed_pct,
    low_pct: band.low_pct,
    high_pct: band.high_pct,
    requires_met,
  });
  const label = STAGE_LABEL[band.stage] || band.stage;
  const hasDrill = !!band.source || (perAdSetBands && perAdSetBands.length > 0);
  const accent = SEVERITY_BORDER[severity] || "";
  const actualLabel = observed_pct == null
    ? "—"
    : observed_pct < 1 ? `${observed_pct.toFixed(2)}%` : `${Math.round(observed_pct)}%`;
  return (
    <div className={`border-b border-slate/8 last:border-b-0 ${accent} ${accent ? "pl-2" : ""}`}>
      <button
        type="button"
        onClick={() => hasDrill && setOpen((v) => !v)}
        className={`w-full grid grid-cols-[1fr_auto_auto] gap-x-4 items-baseline py-2 text-left ${hasDrill ? "hover:bg-slate/3" : "cursor-default"}`}
      >
        <span className="text-[12px] text-ink/75">{label}</span>
        <span className="text-[13px] tabular-nums text-ink font-medium">
          {band.value_kind === "count"
            ? fmtCountRange(band.low_count, band.high_count)
            : fmtPctRange(band.low_pct, band.high_pct)}
        </span>
        <span className={`text-[13px] tabular-nums w-16 text-right ${observed_pct == null ? "text-slate/40" : "text-ink"}`}>{actualLabel}</span>
      </button>
      <div className="flex items-baseline justify-between gap-3 pb-2 -mt-1">
        <span className="text-[11px] text-slate/65 truncate">
          {funnelState?.unmeasured_reason || band.source?.attribution_text || ""}
        </span>
        <ConfidenceLabel confidence={band.confidence} />
      </div>
      {open && hasDrill && <BandSourceDrillIn band={band} perAdSetBands={perAdSetBands} />}
      <span data-severity={severity} className="hidden" />
    </div>
  );
}
